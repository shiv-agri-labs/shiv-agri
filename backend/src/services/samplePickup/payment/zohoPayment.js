/**
 * Zoho Payments (India), UPI only. SAMPLE_PICKUP_PAYMENT_GATEWAY=ZOHO takes real money;
 * ZOHO_SANDBOX uses Zoho's test account and takes none. Each needs its own set of ZOHO_PAYMENTS_*
 * values, because sandbox credentials do not work live.
 *
 * The app opens Zoho's checkout for a payment session created here. What the app reports back is
 * never trusted: the session is always read from Zoho. One session accepts at most one successful
 * payment, so an open session is reused instead of starting a second one.
 *
 * API reference: https://www.zoho.com/in/payments/api/v1/introduction/
 */
const crypto = require('crypto');
const config = require('../../../config/samplePickup');
const { ProviderError } = require('../errors');

const TOKEN_URL = 'https://accounts.zoho.in/oauth/v2/token';
const TIMEOUT_MS = 12 * 1000;
const SESSION_SECONDS = 900; // the longest Zoho allows
const REUSE_IF_LEFT_MS = 5 * 60 * 1000;
const CLAIM_CHECKS = 3;
const CLAIM_WAIT_MS = 2000;

const ENVIRONMENTS = {
  zoho: { apiBase: 'https://payments.zoho.in/api/v1', scopePrefix: 'ZohoPay', soidPrefix: 'zohopay', testMode: false },
  zoho_sandbox: { apiBase: 'https://paymentssandbox.zoho.in/api/v1', scopePrefix: 'ZohoPaySandbox', soidPrefix: 'zohopaysandbox', testMode: true }
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Zoho's docs say milliseconds, but some of their examples are in seconds.
const toMs = (time) => (Number(time) < 1e12 ? Number(time) * 1000 : Number(time));
const isDead = (status) => ['failed', 'canceled', 'blocked'].includes(status);

async function send(url, options) {
  try {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) });
    return { status: response.status, ok: response.ok, body: await response.json().catch(() => null) };
  } catch (err) {
    throw new ProviderError(`Zoho did not respond: ${err.message}`);
  }
}

// ── Access token: lasts an hour, shared by all requests ─────────────────────

let token = null; // { value, expiresAt }
let tokenRequest = null;

async function requestToken() {
  const { clientId, clientSecret, refreshToken } = config.zoho;
  const { body, status } = await send(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'refresh_token', client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken
    })
  });
  if (!body?.access_token) throw new ProviderError(`Zoho sign-in failed: ${body?.error || `HTTP ${status}`}`, { status });
  token = { value: body.access_token, expiresAt: Date.now() + (Number(body.expires_in) || 3600) * 1000 - 5 * 60 * 1000 };
  return token.value;
}

async function getToken() {
  if (token && token.expiresAt > Date.now()) return token.value;
  tokenRequest ||= requestToken().finally(() => { tokenRequest = null; });
  return tokenRequest;
}

function createZohoPayment(name) {
  const { apiBase, testMode } = ENVIRONMENTS[name];

  async function call(method, path, body) {
    const url = `${apiBase}${path}?account_id=${encodeURIComponent(config.zoho.accountId)}`;
    const attempt = async () => {
      const accessToken = await getToken();
      const result = await send(url, {
        method,
        headers: { Authorization: `Zoho-oauthtoken ${accessToken}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {})
      });
      if (result.status === 401 && token?.value === accessToken) token = null;
      return result;
    };
    let result = await attempt();
    if (result.status === 401) result = await attempt(); // the token was withdrawn early
    if (!result.ok || (result.body?.code !== undefined && String(result.body.code) !== '0')) {
      const err = new ProviderError(
        `Zoho ${method} ${path.split('/')[1]}: ${result.body?.code || ''} ${result.body?.message || `HTTP ${result.status}`}`,
        { status: result.status, permanent: [400, 404, 422].includes(result.status) }
      );
      err.zohoCode = result.body?.code;
      throw err;
    }
    return result.body || {};
  }

  async function getSession(id) {
    const { payments_session: session } = await call('GET', `/paymentsessions/${encodeURIComponent(id)}`);
    if (!session) throw new ProviderError('Zoho returned no payment session');
    return session;
  }

  async function findReusable(order) {
    const id = order.payment.providerOrderId;
    if (order.payment.provider !== name || !id) return null;
    const session = await getSession(id);
    const open = ['created', 'in_progress'].includes(session.status);
    return open && toMs(session.expiry_time) - Date.now() > REUSE_IF_LEFT_MS ? id : null;
  }

  async function createSession(order) {
    const { payments_session: session } = await call('POST', '/paymentsessions', {
      amount: order.amounts.total,
      currency: 'INR',
      expires_in: SESSION_SECONDS,
      description: `Sample pickup ${order.orderNumber}`,
      invoice_number: order.orderNumber,
      reference_number: order.orderNumber,
      configurations: { allowed_payment_methods: ['upi'] }
    });
    if (!session?.payments_session_id) throw new ProviderError('Zoho returned no payment session');
    return String(session.payments_session_id);
  }

  /** Reads every session of the order from Zoho. `claimed`: the app says the payment went through. */
  async function readPayment(order, claimed) {
    const ids = order.payment.sessionIds?.length ? [...order.payment.sessionIds].reverse() : [order.payment.providerOrderId];
    let pending = false;
    let failed = false;
    for (const id of ids.filter(Boolean)) {
      const session = await getSession(id);
      const payments = session.payments || [];
      if (session.status === 'succeeded') {
        const payment = payments.find((p) => p.status === 'succeeded') || payments.find((p) => !isDead(p.status));
        if (!payment) throw new ProviderError('Zoho session succeeded but lists no payment');
        return { paid: true, providerPaymentId: String(payment.payment_id), amount: Number(session.amount) };
      }
      if (payments.some((p) => !isDead(p.status))) pending = true;
      if (payments.some((p) => isDead(p.status))) failed = true;
    }
    if (pending || claimed) return { paid: false, pending: true };
    return failed ? { paid: false } : { paid: false, open: true };
  }

  return {
    name,

    isConfigured() {
      const { accountId, apiKey, clientId, clientSecret, refreshToken } = config.zoho;
      return Object.entries({
        ZOHO_PAYMENTS_ACCOUNT_ID: accountId,
        ZOHO_PAYMENTS_API_KEY: apiKey,
        ZOHO_PAYMENTS_CLIENT_ID: clientId,
        ZOHO_PAYMENTS_CLIENT_SECRET: clientSecret,
        ZOHO_PAYMENTS_REFRESH_TOKEN: refreshToken
      }).filter(([, value]) => !value).map(([key]) => key);
    },

    async createPayment(order) {
      const sessionId = (await findReusable(order)) || (await createSession(order));
      return {
        providerOrderId: sessionId,
        // The API key is Zoho's browser key: their checkout needs it in the page.
        checkout: {
          accountId: config.zoho.accountId,
          apiKey: config.zoho.apiKey,
          testMode,
          sessionId,
          amount: order.amounts.total.toFixed(2),
          description: `Sample pickup ${order.orderNumber}`,
          orderNumber: order.orderNumber,
          name: order.address.name,
          phone: `+91${order.phone}`
        }
      };
    },

    checkPayment: (order) => readPayment(order, false),

    async verifyPayment(order, payload) {
      const claimed = payload?.outcome === 'success';
      let result = await readPayment(order, claimed);
      // Zoho can take a moment to record a payment its own checkout has just reported.
      for (let i = 1; claimed && result.pending && i < CLAIM_CHECKS; i++) {
        await wait(CLAIM_WAIT_MS);
        result = await readPayment(order, claimed);
      }
      return result;
    },

    async refund(order) {
      const paymentId = encodeURIComponent(order.payment.providerPaymentId);
      let refund;
      if (order.payment.providerRefundId) {
        ({ refund } = await call('GET', `/refunds/${encodeURIComponent(order.payment.providerRefundId)}`));
      } else {
        // An earlier attempt may have reached Zoho even though we got no answer.
        const { payment } = await call('GET', `/payments/${paymentId}`);
        if (payment?.status === 'refunded' || Number(payment?.amount_refunded) >= order.amounts.total) {
          return { providerRefundId: String(payment.refunds?.[0]?.refund_id || 'refunded_at_zoho') };
        }
        ({ refund } = await call('POST', `/payments/${paymentId}/refunds`, {
          amount: order.amounts.total,
          reason: 'requested_by_customer',
          type: 'initiated_by_merchant',
          description: `Refund for ${order.orderNumber}`
        }));
      }
      if (!refund?.refund_id) throw new ProviderError('Zoho returned no refund');
      if (['failed', 'canceled'].includes(refund.status)) {
        const err = new ProviderError(`Zoho refund ${refund.status}: ${refund.failure_reason || 'no reason given'}`);
        err.refundEnded = true;
        throw err;
      }
      return { providerRefundId: String(refund.refund_id), pending: refund.status !== 'succeeded' };
    },

    /** Header: `t=<time>,v=<signature>`, where the signature covers `<time>.<raw body>`. */
    verifyWebhook(req) {
      const key = config.zoho.webhookSigningKey;
      const header = req.get('X-Zoho-Webhook-Signature');
      if (!key || !header || !req.rawBody) return false;
      const { t, v } = Object.fromEntries(header.split(',').map((part) => {
        const at = part.indexOf('=');
        return [part.slice(0, at).trim(), part.slice(at + 1).trim()];
      }));
      if (!t || !v) return false;
      const expected = crypto.createHmac('sha256', key).update(`${t}.`).update(req.rawBody).digest('hex');
      const given = Buffer.from(v.toLowerCase());
      return given.length === expected.length && crypto.timingSafeEqual(given, Buffer.from(expected));
    },

    /** Only says which order to look at. The outcome is then read from Zoho. */
    parseWebhook(body) {
      const { payment, refund } = body?.event_object || {};
      const text = (value) => (value ? String(value) : null);
      if (refund) return { kind: 'refund', type: body.event_type, paymentId: text(refund.payment_id) };
      if (payment) {
        return {
          kind: 'payment', type: body.event_type, sessionId: text(payment.payments_session_id),
          paymentId: text(payment.payment_id), succeeded: body.event_type === 'payment.succeeded'
        };
      }
      return null;
    }
  };
}

module.exports = { createZohoPayment, ENVIRONMENTS, TOKEN_URL };
