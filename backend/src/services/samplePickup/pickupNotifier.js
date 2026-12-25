/**
 * Messages about a pickup: WhatsApp templates to the customer, in-app alerts to staff.
 * Neither may ever break the order flow, so every failure is logged and swallowed.
 *
 * Template body variables (create them in Meta with exactly these placeholders):
 *   confirmed           {{1}} name  {{2}} order number  {{3}} samples  {{4}} amount paid
 *   confirmed_cod       the same four, but {{4}} is the amount to pay in cash
 *   courier_on_the_way  {{1}} name  {{2}} order number
 *   picked_up           {{1}} name  {{2}} order number
 *   received            {{1}} name  {{2}} order number
 *   pickup_failed       {{1}} name  {{2}} order number
 *   cancelled           {{1}} name  {{2}} order number  {{3}} refund amount ("₹0" if unpaid)
 */
const config = require('../../config/samplePickup');
const SamplePickupOrder = require('../../models/SamplePickupOrder');
const notificationClient = require('../notificationClient');
const notificationService = require('../notificationService');
const { describeItems } = require('../../utils/samplePickupMath');
const logger = require('../../utils/logger');

const LOG = '[SamplePickup]';
const rupees = (amount) => `₹${Number(amount).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const EXTRA_PARAMETERS = {
  confirmed: (order) => [describeItems(order.items), rupees(order.amounts.total)],
  cancelled: (order) => [rupees(order.payment.paidAt ? order.amounts.total : 0)]
};

/**
 * Sends one milestone message. Each event is sent once per shipment attempt, unless `resend`
 * is set: staff who set a status by hand expect a message every time.
 */
async function notifyCustomer(order, event, { resend = false } = {}) {
  const isCashBooking = event === 'confirmed' && order.payment?.provider === 'cod';
  const templateName = config.whatsapp.templates[isCashBooking ? 'confirmed_cod' : event];
  let key = `${event}#${order.shipment?.sequence || 1}`;
  if (!templateName) return;
  try {
    // Claiming the event first keeps a webhook and the reconciler from both sending it.
    const claim = async () => (await SamplePickupOrder.updateOne(
      { _id: order._id, 'notifications.event': { $ne: key } },
      { $push: { notifications: { event: key, status: 'sending', template: templateName } } }
    )).modifiedCount > 0;
    if (!(await claim())) {
      if (!resend) return;
      key = `${key}-${Date.now()}`;
      if (!(await claim())) return;
    }

    let update;
    try {
      const result = await notificationClient.sendWhatsAppTemplate({
        to: `+91${order.phone}`,
        templateName,
        languageCode: config.whatsapp.languageCode,
        bodyParameters: [order.address.name, order.orderNumber, ...(EXTRA_PARAMETERS[event]?.(order) || [])],
        requestId: `${order.orderNumber}-${key}`
      });
      update = {
        'notifications.$.status': 'sent',
        'notifications.$.providerMessageId': result?.providerMessageId || ''
      };
      logger.info(`${LOG} ${order.orderNumber} WhatsApp "${event}" sent`);
    } catch (err) {
      update = { 'notifications.$.status': 'failed', 'notifications.$.error': String(err.message).slice(0, 300) };
      logger.error(`${LOG} ${order.orderNumber} WhatsApp "${event}" failed: ${err.message}`);
    }
    await SamplePickupOrder.updateOne({ _id: order._id, 'notifications.event': key }, { $set: update });
  } catch (err) {
    logger.error(`${LOG} ${order.orderNumber} could not record WhatsApp "${event}": ${err.message}`);
  }
}

/** In-app alert for everyone who manages pickups. */
async function alertStaff(order, title, message) {
  try {
    const recipients = await notificationService.resolveStaffRecipientIds('pickups.orders.manage');
    await notificationService.createForMany(recipients, {
      type: 'system',
      title,
      message: `${order.orderNumber}: ${message}`
    });
    logger.warn(`${LOG} ${order.orderNumber} staff alerted: ${title}`);
  } catch (err) {
    logger.error(`${LOG} ${order.orderNumber} staff alert failed: ${err.message}`);
  }
}

module.exports = { notifyCustomer, alertStaff };
