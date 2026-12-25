/**
 * Delhivery Express, reverse pickup (customer's home → lab).
 * Reference: https://delhivery-express-api-doc.readme.io
 *
 * Reverse shipments use payment_mode "Pickup", and the parcel goes to the `return_*` address.
 * Lifecycle (StatusType / Status): PP Open, Scheduled, Dispatched → PU In Transit, Pending,
 * Dispatched → DL DTO (handed to us) ; CN Canceled, Closed when the pickup did not happen.
 */
const crypto = require('crypto');
const config = require('../../../config/samplePickup');
const logger = require('../../../utils/logger');
const { ProviderError } = require('../errors');

const LOG = '[SamplePickup][Delhivery]';
const TIMEOUT_MS = 15000;
const { delhivery, lab } = config;

async function request(label, url, { token = delhivery.token, method = 'GET', headers = {}, body } = {}) {
  const startedAt = Date.now();
  let response;
  let raw;
  try {
    response = await fetch(url, {
      method,
      headers: { Authorization: `Token ${token}`, Accept: 'application/json', ...headers },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    raw = await response.text();
  } catch (err) {
    logger.error(`${LOG} ${label} failed after ${Date.now() - startedAt}ms: ${err.message}`);
    throw new ProviderError(`Delhivery ${label} did not respond`);
  }
  logger.info(`${LOG} ${label} → ${response.status} (${Date.now() - startedAt}ms)`);

  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { /* handled below */ }
  if (!response.ok || data === null) {
    logger.error(`${LOG} ${label} unexpected response ${response.status}: ${String(raw).slice(0, 300)}`);
    // 4xx other than throttling means the request itself is wrong, so a retry cannot fix it.
    const permanent = response.status >= 400 && response.status < 500 && ![408, 429].includes(response.status);
    throw new ProviderError(`Delhivery ${label} responded ${response.status}`, { permanent, status: response.status });
  }
  return data;
}

/** Delhivery rejects & # % ; \ in payload values. */
const clean = (value) => String(value ?? '').replace(/[&#%;\\]/g, ' ').replace(/\s+/g, ' ').trim();

/** Timestamps arrive without a zone and are Indian time. */
function parseTime(value) {
  if (!value) return new Date();
  const text = String(value);
  const date = new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(text) ? text : `${text}+05:30`);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function toStage(statusType, status) {
  const type = String(statusType || '').toUpperCase();
  const name = String(status || '').trim().toLowerCase();
  if (name === 'lost' || type === 'LT') return 'lost';
  if (type === 'PP') return name === 'dispatched' ? 'courier_on_the_way' : null;
  if (type === 'PU') return name === 'in transit' ? 'picked_up' : 'in_transit';
  if (type === 'DL') return name === 'dto' ? 'received' : null;
  if (type === 'CN') return 'pickup_failed';
  return null;
}

function toEvent(shipment) {
  const status = shipment?.Status;
  if (!shipment?.AWB || !status) return null;
  return {
    waybill: String(shipment.AWB),
    reference: shipment.ReferenceNo ? String(shipment.ReferenceNo) : '',
    statusType: String(status.StatusType || ''),
    status: String(status.Status || ''),
    location: String(status.StatusLocation || ''),
    instructions: String(status.Instructions || ''),
    at: parseTime(status.StatusDateTime),
    stage: toStage(status.StatusType, status.Status)
  };
}

async function fetchShipment(params) {
  const url = `${delhivery.baseUrl}/api/v1/packages/json/?${new URLSearchParams(params)}`;
  const data = await request('tracking', url);
  return data?.ShipmentData?.[0]?.Shipment || null;
}

module.exports = {
  name: 'delhivery',

  isConfigured() {
    const missing = [];
    if (!delhivery.token) missing.push('DELHIVERY_API_TOKEN');
    if (!delhivery.warehouseName) missing.push('DELHIVERY_WAREHOUSE_NAME');
    if (!delhivery.webhookSecret) missing.push('DELHIVERY_WEBHOOK_SECRET');
    if (!lab.phone) missing.push('SAMPLE_PICKUP_LAB_PHONE');
    if (!/^[1-9]\d{5}$/.test(lab.pincode)) missing.push('SAMPLE_PICKUP_LAB_PINCODE');
    // Staging answers with test data, so real customers must never be quoted or booked from it.
    if (config.isProduction && delhivery.baseUrl.includes('staging')) missing.push('a live DELHIVERY_BASE_URL');
    return missing;
  },

  async checkPincode(pin) {
    const url = `${delhivery.baseUrl}/c/api/pin-codes/json/?${new URLSearchParams({ filter_codes: pin })}`;
    const data = await request('pincode check', url);
    const match = (data.delivery_codes || [])
      .map((entry) => entry.postal_code)
      .find((code) => String(code?.pin) === String(pin));
    return {
      serviceable: String(match?.pickup || '').toUpperCase() === 'Y',
      stateCode: match?.state_code || '',
      district: match?.district || ''
    };
  },

  async getRate({ fromPin, toPin, weightGm }) {
    const params = new URLSearchParams({
      md: delhivery.shippingMode.toLowerCase() === 'express' ? 'E' : 'S',
      cgm: String(weightGm),
      o_pin: fromPin,
      d_pin: toPin,
      ss: 'DTO',
      pt: 'Pre-paid' // required; the only documented values are Pre-paid and COD
    });
    const data = await request(
      'rate',
      `${delhivery.rateBaseUrl}/api/kinko/v1/invoice/charges/.json?${params}`,
      { token: delhivery.rateToken }
    );
    const amount = Number((Array.isArray(data) ? data[0] : data)?.total_amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new ProviderError('Delhivery returned no shipping charge');
    }
    return Math.round(amount * 100) / 100;
  },

  async createPickup({ order, address, reference }) {
    const { shipment } = order;
    const payload = {
      pickup_location: { name: delhivery.warehouseName },
      shipments: [{
        order: reference,
        payment_mode: 'Pickup',
        shipping_mode: delhivery.shippingMode,
        name: clean(address.name),
        phone: order.phone,
        add: clean([address.line, address.landmark].filter(Boolean).join(', ')),
        city: clean(address.city),
        state: address.state,
        country: 'India',
        pin: address.pincode,
        return_name: clean(lab.name),
        return_add: clean(lab.address),
        return_city: lab.city,
        return_state: lab.state,
        return_country: 'India',
        return_pin: lab.pincode,
        return_phone: lab.phone,
        products_desc: 'Soil and water samples for laboratory testing',
        order_date: new Date().toISOString(),
        total_amount: order.amounts.samples,
        quantity: String(order.sampleCount),
        weight: String(shipment.weightGm),
        shipment_length: shipment.lengthCm,
        shipment_width: shipment.widthCm,
        shipment_height: shipment.heightCm,
        ...(shipment.fragile ? { fragile_shipment: true } : {})
      }]
    };
    const data = await request('create pickup', `${delhivery.baseUrl}/api/cmu/create.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ format: 'json', data: JSON.stringify(payload) }).toString()
    });
    const pack = data.packages?.[0];
    if (!pack?.waybill || String(pack.status || '').toLowerCase() === 'fail') {
      const remarks = [].concat(pack?.remarks || [], data.rmk || []).filter(Boolean).join('; ');
      throw new ProviderError(`Delhivery did not accept the pickup: ${remarks || 'no reason given'}`.slice(0, 400));
    }
    return { waybill: String(pack.waybill) };
  },

  async findByReference(reference) {
    const shipment = await fetchShipment({ ref_ids: reference }).catch((err) => {
      if ([400, 404].includes(err.status)) return null; // Delhivery has no such order
      throw err;
    });
    return shipment?.AWB && String(shipment.ReferenceNo) === reference ? { waybill: String(shipment.AWB) } : null;
  },

  async cancelPickup(waybill) {
    const data = await request('cancel pickup', `${delhivery.baseUrl}/api/p/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ waybill, cancellation: 'true' })
    });
    if (data.status !== true && String(data.status).toLowerCase() !== 'true') {
      throw new ProviderError(
        `Delhivery refused the cancellation: ${data.remark || data.error || 'no reason given'}`,
        { permanent: true }
      );
    }
  },

  async track(order) {
    return toEvent(await fetchShipment({ waybill: order.shipment.waybill }));
  },

  /**
   * Delhivery sends whatever header we register with them. Accepts the secret in
   * `X-Webhook-Secret` or `Authorization: Token|Bearer <secret>`.
   */
  verifyWebhook(req) {
    if (!delhivery.webhookSecret) return false;
    const given = req.get('X-Webhook-Secret') || String(req.get('Authorization') || '').replace(/^(Token|Bearer)\s+/i, '');
    const hash = (value) => crypto.createHash('sha256').update(String(value)).digest();
    return crypto.timingSafeEqual(hash(given), hash(delhivery.webhookSecret));
  },

  parseWebhook: (body) => toEvent(body?.Shipment)
};
