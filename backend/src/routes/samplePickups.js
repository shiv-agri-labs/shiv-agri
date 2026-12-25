const express = require('express');
const controller = require('../controllers/samplePickupController');
const { authenticate, requirePermission } = require('../middleware/auth');
const { simpleRateLimit } = require('../middleware/simpleRateLimit');

const router = express.Router();

const quoteLimit = simpleRateLimit({ windowMs: 60 * 1000, max: 20, name: 'pickup-quote' });
const orderLimit = simpleRateLimit({ windowMs: 10 * 60 * 1000, max: 30, name: 'pickup-order' });

// Public
router.get('/config', controller.getConfig);
router.post('/quote', quoteLimit, controller.getQuote);

// Courier status updates. Authenticated by the shared secret inside the provider.
router.post('/webhooks/courier', controller.courierWebhook);
// Payment and refund updates, authenticated by the gateway's signature.
router.post('/webhooks/payment', controller.paymentWebhook);

// Staff
const canView = [authenticate, requirePermission('pickups.orders.view')];
const canManage = [authenticate, requirePermission('pickups.orders.manage')];
router.get('/admin/orders', canView, controller.listAll);
router.get('/admin/summary', canView, controller.getSummary);
router.get('/admin/orders/:id', canView, controller.getOne);
router.post('/admin/orders/:id/retry-pickup', canManage, controller.retryPickup);
router.post('/admin/orders/:id/courier-address', canManage, controller.setCourierAddress);
router.post('/admin/orders/:id/retry-address', canManage, controller.retryAddress);
router.post('/admin/orders/:id/retry-refund', canManage, controller.retryRefund);
router.post('/admin/orders/:id/refresh', canManage, controller.refresh);
router.post('/admin/orders/:id/status', canManage, controller.setStatus);
router.post('/admin/orders/:id/cash-received', canManage, controller.recordCash);
router.post('/admin/orders/:id/cancel', canManage, controller.cancel);

// Customer: every query is scoped to the signed-in user inside the service.
router.get('/addresses', authenticate, controller.listAddresses);
router.get('/orders', authenticate, controller.listMine);
router.post('/orders', orderLimit, authenticate, controller.createOrder);
router.get('/orders/:id', authenticate, controller.getMine);
router.post('/orders/:id/payment', orderLimit, authenticate, controller.retryPayment);
router.post('/orders/:id/payment/confirm', authenticate, controller.confirmPayment);
router.post('/orders/:id/cancel', authenticate, controller.cancelMine);

module.exports = router;
