/**
 * Every 10 minutes (SAMPLE_PICKUP_RECONCILE_INTERVAL_MS): closes unpaid orders, retries courier
 * bookings and refunds, and checks shipments whose webhook updates went missing.
 * Runs even while the module is hidden, so orders already taken are still finished.
 */
const config = require('../../config/samplePickup');
const samplePickupService = require('./samplePickupService');
const logger = require('../../utils/logger');

const INITIAL_DELAY_MS = 60 * 1000;
let handle = null;
let running = false;

async function tick() {
  if (running) return;
  running = true;
  try {
    await samplePickupService.reconcile();
  } catch (err) {
    logger.error(`[SamplePickup] Reconcile failed: ${err.message}`, { stack: err.stack });
  } finally {
    running = false;
  }
}

function startScheduled() {
  if (handle) return;
  samplePickupService.logAvailability();
  setTimeout(tick, INITIAL_DELAY_MS).unref();
  handle = setInterval(tick, config.reconcileIntervalMs);
  handle.unref();
}

module.exports = { startScheduled };
