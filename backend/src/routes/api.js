const express = require('express');
const router = express.Router();
const soilTestingRoutes = require('./soilTesting');
const waterTestingRoutes = require('./waterTesting');
const fertilizerTestingRoutes = require('./fertilizerTesting');
const pdfGenerationRoutes = require('./pdfGeneration');
const rolesRoutes = require('./roles');
const usersRoutes = require('./users');
const managerialWorkRoutes = require('./managerialWork');
const projectRoutes = require('./projects');
const transactionRoutes = require('./transactions');
const notificationRoutes = require('./notifications');
const whatsappDeliveryRoutes = require('./whatsappDelivery');
const reportDeliveryRoutes = require('./reportDelivery');
const publicReportRoutes = require('./publicReports');
const samplePickupRoutes = require('./samplePickups');

router.get('/', (req, res) => {
  res.json({ message: 'Welcome to Shiv Agri API' });
});

router.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'Server is running' });
});

// Soil Testing routes
router.use('/soil-testing', soilTestingRoutes);

// Fertilizer Testing routes
router.use('/fertilizer-testing', fertilizerTestingRoutes);

// Water Testing routes
router.use('/water-testing', waterTestingRoutes);

// PDF Generation routes
router.use('/pdf', pdfGenerationRoutes);

// Roles and Permissions routes
router.use('/roles', rolesRoutes);

// User Management routes
router.use('/users', usersRoutes);

// Managerial Work routes (Receipts, Invoices, Letters)
router.use('/managerial-work', managerialWorkRoutes);

// Project Management routes
router.use('/projects', projectRoutes);

// Transaction Management routes
router.use('/transactions', transactionRoutes);

// Notifications
router.use('/notifications', notificationRoutes);

// WhatsApp delivery telemetry (admin dashboard). Deliberately NOT under /notifications:
// nginx routes /api/notifications/whatsapp straight to the notification-service, which
// would bypass this proxy and its admin check entirely.
router.use('/admin/whatsapp', whatsappDeliveryRoutes);

// Lab report delivery to farmers (WhatsApp / email) + delivery audit dashboard
router.use('/report-delivery', reportDeliveryRoutes);

// Home sample pickup: booking, tracking, courier webhook and the staff screen
router.use('/sample-pickups', samplePickupRoutes);

// Unauthenticated, token-gated report links (WhatsApp button target) + app-link manifests
router.use('/public', publicReportRoutes);

module.exports = router;
