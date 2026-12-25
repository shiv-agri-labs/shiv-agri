const service = require('../services/samplePickup/samplePickupService');
const { SamplePickupError } = require('../services/samplePickup/errors');
const logger = require('../utils/logger');

const LOG = '[SamplePickup]';

/** Runs a handler, answers `{ success, data }`, and maps errors to `{ success, error, code }`. */
const handle = (work, status = 200) => async (req, res) => {
  try {
    const data = await work(req);
    res.status(status).json({ success: true, data });
  } catch (err) {
    if (err instanceof SamplePickupError) {
      logger.warn(`${LOG} ${req.method} ${req.path} → ${err.status} ${err.code}: ${err.message}`);
      return res.status(err.status).json({
        success: false, error: err.message, code: err.code, ...(err.details ? { details: err.details } : {})
      });
    }
    logger.error(`${LOG} ${req.method} ${req.path} failed: ${err.message}`, { stack: err.stack });
    res.status(500).json({ success: false, error: 'Something went wrong. Please try again.', code: 'INTERNAL_ERROR' });
  }
};

const handleList = (work) => async (req, res) => {
  try {
    res.json({ success: true, ...(await work(req)) });
  } catch (err) {
    logger.error(`${LOG} ${req.method} ${req.path} failed: ${err.message}`, { stack: err.stack });
    res.status(500).json({ success: false, error: 'Could not load pickups. Please try again.', code: 'INTERNAL_ERROR' });
  }
};

module.exports = {
  // Public
  getConfig: handle(async () => service.getPublicConfig()),
  getQuote: handle((req) => service.getQuote({ items: req.body?.items, pincode: req.body?.pincode })),
  courierWebhook: handle((req) => service.handleCourierWebhook(req)),
  paymentWebhook: handle(async (req) => service.handlePaymentWebhook(req)),

  // Customer
  createOrder: handle((req) => service.createOrder({
    user: req.user,
    items: req.body?.items,
    pincode: req.body?.pincode,
    address: req.body?.address,
    expectedTotal: req.body?.expectedTotal,
    clientRequestId: req.body?.clientRequestId,
    paymentMethod: req.body?.paymentMethod
  }), 201),
  retryPayment: handle((req) => service.retryPayment(req.params.id, req.user, req.body?.paymentMethod)),
  confirmPayment: handle((req) => service.confirmPayment(req.params.id, req.user, req.body || {})),
  listMine: handleList((req) => service.listForCustomer(req.user, req.query)),
  getMine: handle((req) => service.getForCustomer(req.params.id, req.user)),
  cancelMine: handle((req) => service.cancelByCustomer(req.params.id, req.user)),
  listAddresses: handle((req) => service.listAddresses(req.user)),

  // Staff
  listAll: handleList((req) => service.listForStaff(req.query)),
  getSummary: handle((req) => service.getSummary(req.query)),
  getOne: handle((req) => service.getForStaff(req.params.id)),
  retryPickup: handle((req) => service.retryPickup(req.params.id, req.user)),
  setCourierAddress: handle((req) => service.releaseAddress(req.params.id, req.user, req.body || {})),
  retryAddress: handle((req) => service.releaseAddress(req.params.id, req.user)),
  retryRefund: handle((req) => service.retryRefund(req.params.id, req.user)),
  refresh: handle((req) => service.refreshFromCourier(req.params.id)),
  setStatus: handle((req) => service.setStatusByStaff(
    req.params.id, { status: req.body?.status, notify: req.body?.notify }, req.user
  )),
  recordCash: handle((req) => service.recordCash(req.params.id, req.user)),
  cancel: handle((req) => service.cancelByStaff(req.params.id, req.user, req.body?.reason))
};
