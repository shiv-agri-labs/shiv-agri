/**
 * Online payment providers. To connect another gateway, add a file here that implements the
 * functions below, register it, and set SAMPLE_PICKUP_PAYMENT_GATEWAY to its name.
 *
 *   isConfigured()                  → string[] of missing settings ([] when ready)
 *   createPayment(order)            → { providerOrderId, checkout } ; `checkout` goes to the app
 *   verifyPayment(order, payload)   → { paid, providerPaymentId, amount }, or when not paid
 *                                     { paid: false, pending?, open? }: `pending` means money may
 *                                     still arrive, `open` that nothing was tried yet.
 *                                     MUST be decided by a server-side signature or API check
 *   refund(order)                   → { providerRefundId, pending? } ; full amount, and it MUST be
 *                                     idempotent per order because failed calls are retried. While
 *                                     `pending` it is called again later to see if it finished
 *
 * Optional, for gateways that can be asked about a payment without the customer's app:
 *   checkPayment(order)             → same as verifyPayment
 *   verifyWebhook(req) / parseWebhook(body) → boolean / event | null
 *
 * Cash on delivery is not a provider: see `placeCodOrder` in ../samplePickupService.
 */
const config = require('../../../config/samplePickup');

const zoho = (name) => () => require('./zohoPayment').createZohoPayment(name);

const providers = {
  zoho: zoho('zoho'),
  zoho_sandbox: zoho('zoho_sandbox'),
  test: () => require('./testPayment')
};

/** Gateways that take no money. */
const TEST_GATEWAYS = ['test', 'zoho_sandbox'];

/** The gateway for new payments, or the named one. Existing orders pass `payment.provider`. */
function getPaymentProvider(name = config.paymentGateway) {
  const load = Object.hasOwn(providers, name) ? providers[name] : null;
  return load ? load() : null;
}

module.exports = { getPaymentProvider, TEST_GATEWAYS };
