/**
 * Courier providers. Each one implements:
 *
 *   isConfigured()                        → string[] of missing settings ([] when ready)
 *   checkPincode(pin)                     → { serviceable, stateCode, district }
 *   getRate({ fromPin, toPin, weightGm }) → rupees, tax included
 *   createPickup({ order, address, reference }) → { waybill }; `address` is in English
 *   findByReference(reference)            → { waybill } | null
 *   cancelPickup(waybill)                 → resolves when cancelled, throws ProviderError if refused
 *   track(order)                          → event | null
 *   verifyWebhook(req) / parseWebhook(body) → boolean / event | null
 *
 * An event is { waybill, reference, statusType, status, location, instructions, at, stage }
 * where `stage` is one of: courier_on_the_way, picked_up, in_transit, received,
 * pickup_failed, lost, or null when the scan does not change the order.
 */
const config = require('../../../config/samplePickup');

const providers = {
  delhivery: () => require('./delhiveryCourier'),
  test: () => require('./testCourier')
};

/**
 * The courier for new orders, or the named one. Existing orders pass `shipment.provider`, so
 * switching between TEST and DELHIVERY never moves an order to a courier that does not know it.
 */
function getCourier(name = config.courierProvider) {
  const load = providers[name];
  return load ? load() : null;
}

/** The courier whose secret this webhook carries, or null. */
const getCourierForWebhook = (req) =>
  Object.values(providers).map((load) => load()).find((courier) => courier.verifyWebhook(req)) || null;

module.exports = { getCourier, getCourierForWebhook };
