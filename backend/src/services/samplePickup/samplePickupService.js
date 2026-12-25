/**
 * Home sample pickup: quote → order → payment → courier → lab.
 *
 * Rules that hold everywhere:
 *   - Prices and the delivery charge are always calculated here, never taken from a client.
 *   - The courier is booked only after the payment provider confirms the money.
 *   - A Gujarati address is put into English after the order is confirmed and before the courier
 *     is booked. If that fails the order stays confirmed, on hold, until staff type it.
 *   - Status changes go through `transition`, which is a single conditional update, so a
 *     webhook, a person and the reconciler can act at once without undoing each other.
 *   - Calls that move money or parcels hold a short lock on the order (`withLock`).
 */
const crypto = require('crypto');
const mongoose = require('mongoose');
const config = require('../../config/samplePickup');
const { features } = require('../../config/features');
const SamplePickupOrder = require('../../models/SamplePickupOrder');
const SamplePickupCounter = require('../../models/SamplePickupCounter');
const User = require('../../models/User');
const { getCourier, getCourierForWebhook } = require('./courier');
const { getPaymentProvider, TEST_GATEWAYS } = require('./payment');
const { convertAddress, findProblem, pickFields } = require('./addressConverter');
const { SamplePickupError } = require('./errors');
const { notifyCustomer, alertStaff } = require('./pickupNotifier');
const { addMoney, sameMoney, priceItems, buildParcel, withNames } = require('../../utils/samplePickupMath');
const logger = require('../../utils/logger');

const LOG = '[SamplePickup]';
const LOCK_MS = 2 * 60 * 1000;
const RATE_CACHE_MS = 10 * 60 * 1000;
const MAX_EVENTS = 200;
const MAX_REFUND_ATTEMPTS = 5;
const REFUND_CHECK_MS = 60 * 60 * 1000;
// A checkout stays open for 15 minutes, and a UPI payment may be recorded a little later.
const PAYMENT_CHECK_MS = 30 * 60 * 1000;
const PAYMENT_CHECK_LIMIT_MS = 24 * 60 * 60 * 1000;
const DEFAULT_NAME = 'New User';

// Until the courier has the parcel, the customer may cancel for a full refund.
const CANCELLABLE = ['awaiting_payment', 'payment_failed', 'paid', 'pickup_booked', 'courier_on_the_way', 'pickup_failed'];
const PAYABLE = ['awaiting_payment', 'payment_failed'];
const WITH_COURIER = ['paid', 'pickup_booked', 'courier_on_the_way', 'picked_up', 'in_transit'];

/** Which statuses each courier stage may follow. Later scans never move an order back. */
const COURIER_TRANSITIONS = {
  courier_on_the_way: ['paid', 'pickup_booked'],
  picked_up: ['paid', 'pickup_booked', 'courier_on_the_way', 'pickup_failed'],
  in_transit: ['paid', 'pickup_booked', 'courier_on_the_way', 'pickup_failed', 'picked_up'],
  received: ['paid', 'pickup_booked', 'courier_on_the_way', 'pickup_failed', 'picked_up', 'in_transit'],
  pickup_failed: ['paid', 'pickup_booked', 'courier_on_the_way'],
  lost: ['picked_up', 'in_transit']
};

/**
 * What staff may set by hand, in any order and in either direction, once an order is confirmed
 * (paid, or booked with cash on delivery). After cash is recorded, stages that allow a free
 * cancellation are left out, because cash cannot be refunded automatically. Payment, cancellation and refund are left out: they move money and have their own actions.
 */
const MANUAL_STATUSES = [
  'pickup_booked', 'courier_on_the_way', 'picked_up', 'in_transit', 'received',
  'testing', 'report_ready', 'pickup_failed', 'lost'
];
const isCod = (order) => order.payment.provider === 'cod';
const manualStatusesFor = (order) => {
  const confirmed = order.payment.paidAt || order.payment.status === 'cash_due';
  if (!confirmed || !['paid', ...MANUAL_STATUSES].includes(order.status)) return [];
  const cashTaken = isCod(order) && order.payment.paidAt;
  return MANUAL_STATUSES.filter((status) =>
    status !== order.status && !(cashTaken && CANCELLABLE.includes(status)));
};

// Cash can be recorded once the samples have left the customer.
const CASH_RECORDABLE = ['picked_up', 'in_transit', 'received', 'testing', 'report_ready'];
const canRecordCash = (order) => order.payment.status === 'cash_due' && CASH_RECORDABLE.includes(order.status);

// ── Availability & catalogue ────────────────────────────────────────────────

/** Why the module cannot take bookings; empty when it can. Reasons are for logs and staff. */
function getBlockers() {
  const blockers = [];
  if (!config.enabled) blockers.push('SAMPLE_PICKUP_ENABLED is not true');
  if (!features.otpLoginEnabled) blockers.push('OTP_LOGIN_ENABLED is false');
  for (const type of config.sampleTypes) {
    for (const test of type.tests) {
      if (!test.price) blockers.push(`no price set for ${test.label.toLowerCase()}`);
    }
  }
  const courier = getCourier();
  if (!courier) blockers.push(`courier "${config.courierProvider}" cannot be used here`);
  else courier.isConfigured().forEach((name) => blockers.push(`${name} is not set`));
  if (config.paymentOn === null) blockers.push('SAMPLE_PICKUP_PAYMENT must be ON or OFF');
  if (config.paymentOn) {
    const payment = getPaymentProvider();
    if (!config.paymentGateway) blockers.push('SAMPLE_PICKUP_PAYMENT_GATEWAY is not set');
    else if (!payment) blockers.push(`payment gateway "${config.paymentGateway}" is not connected`);
    else payment.isConfigured().forEach((name) => blockers.push(`${name} is not set`));
  }
  return blockers;
}

/** How new orders are paid: through the gateway, or in cash while online payment is off. */
const getPaymentMethod = () => (config.paymentOn ? 'online' : 'cod');
const describePayment = () => (config.paymentOn ? config.paymentGateway : 'off, cash due later');

const isAvailable = () => getBlockers().length === 0;

const getTestFlags = () => ({
  testDelivery: config.courierProvider === 'test',
  testPayment: config.paymentOn === true && TEST_GATEWAYS.includes(config.paymentGateway)
});

function logAvailability() {
  if (!config.enabled) {
    logger.info(`${LOG} Home sample pickup is OFF (SAMPLE_PICKUP_ENABLED)`);
    return;
  }
  const blockers = getBlockers();
  if (blockers.length) logger.error(`${LOG} Enabled but NOT available to customers: ${blockers.join('; ')}`);
  else logger.info(`${LOG} Home sample pickup is ON (courier=${config.courierProvider}, payment=${describePayment()})`);
  if (!config.sarvamApiKey) logger.warn(`${LOG} SARVAM_API_KEY is not set: orders with a Gujarati address will wait for staff`);
  if (config.paymentOn && getPaymentProvider()?.verifyWebhook && !config.zoho.webhookSigningKey) {
    logger.warn(`${LOG} ZOHO_PAYMENTS_WEBHOOK_SIGNING_KEY is not set: a payment made after the customer closes the page is noticed only by the ${Math.round(config.reconcileIntervalMs / 60000)}-minute check`);
  }
  const { testDelivery, testPayment } = getTestFlags();
  if (testDelivery) logger.warn(`${LOG} TEST DELIVERY: no courier is sent and delivery charges are made up`);
  if (testPayment) logger.warn(`${LOG} TEST PAYMENT (${config.paymentGateway}): no money is taken`);
  if (testPayment && !testDelivery) logger.warn(`${LOG} Test payments are booking REAL courier pickups`);
}

function assertAvailable() {
  if (!isAvailable()) {
    throw new SamplePickupError('Home sample pickup is not open right now.', { status: 503, code: 'PICKUP_UNAVAILABLE' });
  }
}

const getCatalogue = () => config.sampleTypes.map(({ key, label, labelGu, packing, packingGu, tests }) => ({
  key,
  label,
  labelGu,
  packing,
  packingGu,
  maxQuantity: config.maxPerType,
  tests: tests.map(({ key: testKey, label: testLabel, labelGu: testLabelGu, description, descriptionGu, price }) => ({
    key: testKey, label: testLabel, labelGu: testLabelGu, description, descriptionGu, price
  }))
}));

function getPublicConfig() {
  if (!isAvailable()) return { enabled: false };
  return {
    enabled: true,
    ...getTestFlags(),
    paymentMethod: getPaymentMethod(),
    sampleTypes: getCatalogue()
  };
}

// ── Quote ───────────────────────────────────────────────────────────────────

const rateCache = new Map();

async function cached(key, load) {
  const hit = rateCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  const value = await load();
  if (rateCache.size > 2000) rateCache.clear();
  rateCache.set(key, { value, expiresAt: Date.now() + RATE_CACHE_MS });
  return value;
}

async function buildQuote({ items: rawItems, pincode: rawPin }) {
  const { items, error } = priceItems(rawItems);
  if (error) throw new SamplePickupError(error, { code: 'INVALID_ITEMS' });

  const pincode = String(rawPin || '').trim();
  if (!/^[1-9]\d{5}$/.test(pincode)) {
    throw new SamplePickupError('Enter the 6-digit PIN code of the pickup address.', { code: 'INVALID_PINCODE' });
  }
  const { serviceState, lab } = config;
  const outsideArea = () => new SamplePickupError(
    `We collect only within ${serviceState.name} for now. Try a ${serviceState.name} PIN code.`,
    { status: 422, code: 'OUTSIDE_SERVICE_AREA' }
  );
  if (!serviceState.pinPattern.test(pincode)) throw outsideArea();

  const courier = getCourier();
  const parcel = buildParcel(items);
  let area;
  let delivery;
  try {
    area = await cached(`pin:${pincode}`, () => courier.checkPincode(pincode));
    if (area.serviceable && area.stateCode === serviceState.code) {
      delivery = await cached(`rate:${pincode}:${parcel.chargeableWeightGm}`, () =>
        courier.getRate({ fromPin: pincode, toPin: lab.pincode, weightGm: parcel.chargeableWeightGm }));
    }
  } catch (err) {
    logger.error(`${LOG} Quote failed for PIN ${pincode}: ${err.message}`);
    throw new SamplePickupError(
      'We could not get the delivery charge from the courier. Please try again in a few minutes.',
      { status: 503, code: 'RATE_UNAVAILABLE' }
    );
  }
  if (area.stateCode && area.stateCode !== serviceState.code) throw outsideArea();
  if (!area.serviceable) {
    throw new SamplePickupError(
      'The courier does not collect from this PIN code yet. Try a nearby PIN code.',
      { status: 422, code: 'NOT_SERVICEABLE' }
    );
  }
  if (!delivery) throw outsideArea();

  const samples = addMoney(...items.map((i) => i.lineTotal));
  return {
    pincode,
    district: area.district,
    state: serviceState.name,
    items,
    parcel,
    amounts: { samples, delivery, total: addMoney(samples, delivery) }
  };
}

const toQuoteView = ({ pincode, district, state, items, amounts }) =>
  ({ pincode, district, state, items: items.map((item) => withNames(item)), amounts });

async function getQuote(input) {
  assertAvailable();
  const quote = await buildQuote(input);
  logger.info(`${LOG} Quote pin=${quote.pincode} weight=${quote.parcel.chargeableWeightGm}g delivery=${quote.amounts.delivery} total=${quote.amounts.total}`);
  return toQuoteView(quote);
}

// ── Order helpers ───────────────────────────────────────────────────────────

const historyEntry = (status, { source, note = '', actor = null }) => ({
  status, at: new Date(), source, note, by: actor?._id, byName: actor?.name || ''
});

/** Moves an order to `to` only if it is currently in one of `from`. Returns the new doc or null. */
async function transition(orderId, from, to, meta, set = {}) {
  const updated = await SamplePickupOrder.findOneAndUpdate(
    { _id: orderId, status: { $in: from } },
    {
      $set: { ...set, status: to, statusChangedAt: new Date() },
      $push: { statusHistory: historyEntry(to, meta) }
    },
    { new: true }
  );
  if (updated) logger.info(`${LOG} ${updated.orderNumber} → ${to} (${meta.source}${meta.note ? `: ${meta.note}` : ''})`);
  return updated;
}

/** Runs `work(order)` while holding the order's lock, or throws ORDER_BUSY. */
async function withLock(orderId, work) {
  const token = crypto.randomUUID();
  const now = new Date();
  const order = await SamplePickupOrder.findOneAndUpdate(
    { _id: orderId, $or: [{ lockedUntil: null }, { lockedUntil: { $lt: now } }] },
    { $set: { lockToken: token, lockedUntil: new Date(now.getTime() + LOCK_MS) } },
    { new: true }
  );
  if (!order) {
    throw new SamplePickupError('This order is being updated. Please try again in a moment.', { status: 409, code: 'ORDER_BUSY' });
  }
  try {
    return await work(order);
  } finally {
    await SamplePickupOrder.updateOne({ _id: orderId, lockToken: token }, { $unset: { lockToken: 1, lockedUntil: 1 } })
      .catch((err) => logger.error(`${LOG} ${order.orderNumber} unlock failed: ${err.message}`));
  }
}

const notFound = () => new SamplePickupError('We could not find this pickup.', { status: 404, code: 'NOT_FOUND' });

async function findOrder(id, user = null) {
  if (!mongoose.isValidObjectId(id)) throw notFound();
  const order = await SamplePickupOrder.findOne({ _id: id, ...(user ? { user: user._id } : {}) });
  if (!order) throw notFound();
  return order;
}

/** Last ten digits of the account's verified +91 number. Login, pickup and WhatsApp all use it. */
function getVerifiedPhone(user) {
  const digits = String(user.metadata?.phoneNumberNormalized || '').replace(/\D/g, '');
  const national = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  if (!user.phoneVerified || !/^[6-9]\d{9}$/.test(national)) {
    throw new SamplePickupError('Confirm your mobile number before booking a pickup.', { status: 403, code: 'PHONE_NOT_VERIFIED' });
  }
  return national;
}

function readAddress(raw, quote) {
  const field = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const address = {
    name: field(raw?.name, 80),
    line: field(raw?.line, 200),
    landmark: field(raw?.landmark, 100),
    city: field(raw?.city, 60),
    district: quote.district,
    state: quote.state,
    pincode: quote.pincode
  };
  if (!address.name || !address.line || !address.city) {
    throw new SamplePickupError('Fill in the name, address and city so the courier can find you.', { code: 'INVALID_ADDRESS' });
  }
  return address;
}

// ── Views ───────────────────────────────────────────────────────────────────

function toCustomerView(order) {
  return {
    id: String(order._id),
    orderNumber: order.orderNumber,
    status: order.status,
    statusChangedAt: order.statusChangedAt,
    createdAt: order.createdAt,
    phone: order.phone,
    address: order.address,
    items: Array.from(order.items, (item) => withNames(item)),
    sampleCount: order.sampleCount,
    amounts: order.amounts,
    paymentStatus: order.payment.status,
    paymentMethod: isCod(order) ? 'cod' : 'online',
    testDelivery: order.shipment.provider === 'test',
    testPayment: TEST_GATEWAYS.includes(order.payment.provider),
    waybill: order.shipment.state === 'booked' ? order.shipment.waybill : null,
    canCancel: CANCELLABLE.includes(order.status),
    canPay: PAYABLE.includes(order.status),
    addressOnHold: isAddressOnHold(order),
    history: (order.statusHistory || []).map(({ status, at }) => ({ status, at }))
  };
}

function toStaffView(order, { detail = false } = {}) {
  const view = {
    ...toCustomerView(order),
    shipmentState: order.shipment.state,
    waybill: order.shipment.waybill || null,
    needsAttention: (['failed', 'on_hold'].includes(order.shipment.state) && order.status === 'paid') || order.payment.status === 'refund_failed' ||
      ['pickup_failed', 'lost'].includes(order.status),
    allowedStatuses: manualStatusesFor(order),
    canRetryPickup: canRetryPickup(order),
    canRefresh: Boolean(order.shipment.waybill) && WITH_COURIER.includes(order.status),
    canRetryRefund: order.payment.status === 'refund_failed',
    canRecordCash: canRecordCash(order)
  };
  if (!detail) return view;
  return {
    ...view,
    cancelReason: order.cancelReason,
    courierAddress: order.courierAddress || null,
    history: order.statusHistory,
    courierEvents: order.courierEvents.map(({ key, ...event }) => event),
    notifications: order.notifications,
    payment: order.payment,
    shipment: order.shipment
  };
}

// ── Customer actions ────────────────────────────────────────────────────────

/** Refuses when payment was switched on or off after the customer's page loaded. */
function assertPaymentMethod(shown) {
  if (shown !== getPaymentMethod()) {
    throw new SamplePickupError('The way of paying has changed. Reload the page and try again.', {
      status: 409, code: 'PAYMENT_METHOD_CHANGED'
    });
  }
}

async function beginPayment(order) {
  // An earlier checkout may have been paid without the app hearing about it: never charge twice.
  if (canCheckPayment(order)) {
    const { pending } = await settlePayment(order._id, (provider, current) => provider.checkPayment(current));
    if (pending) throw paymentUnconfirmed();
    const current = await SamplePickupOrder.findById(order._id);
    if (!PAYABLE.includes(current.status)) return { order: toCustomerView(current), payment: null };
    order = current;
  }
  return config.paymentOn ? startPayment(order) : placeCodOrder(order);
}

/** Confirms the order without a payment and books the courier. The cash is recorded by staff later. */
async function placeCodOrder(order) {
  const placed = await transition(order._id, PAYABLE, 'paid', { source: 'customer', note: 'Cash on delivery' }, {
    'payment.provider': 'cod',
    'payment.status': 'cash_due',
    'shipment.state': 'pending',
    'shipment.reference': order.orderNumber,
    'shipment.nextAttemptAt': new Date()
  });
  if (placed) {
    // Neither throws, and the customer should not wait on WhatsApp or the courier.
    notifyCustomer(placed, 'confirmed');
    bookPickup(placed._id);
    return { order: toCustomerView(placed), payment: null };
  }
  const current = await SamplePickupOrder.findById(order._id);
  if (isCod(current)) return { order: toCustomerView(current), payment: null }; // a double tap
  throw new SamplePickupError('This pickup can no longer be paid for.', { status: 409, code: 'NOT_PAYABLE' });
}

async function startPayment(order) {
  const provider = getPaymentProvider();
  try {
    const { providerOrderId, checkout } = await provider.createPayment(order);
    const updated = await SamplePickupOrder.findOneAndUpdate(
      { _id: order._id, status: { $in: PAYABLE } },
      {
        $set: {
          'payment.provider': provider.name,
          'payment.providerOrderId': providerOrderId,
          'payment.status': 'pending',
          ...(provider.checkPayment ? { 'payment.checkUntil': new Date(Date.now() + PAYMENT_CHECK_MS) } : {})
        },
        ...(provider.checkPayment ? { $addToSet: { 'payment.sessionIds': providerOrderId } } : {})
      },
      { new: true }
    );
    if (!updated) throw new SamplePickupError('This pickup can no longer be paid for.', { status: 409, code: 'NOT_PAYABLE' });
    return { order: toCustomerView(updated), payment: { provider: provider.name, checkout } };
  } catch (err) {
    if (err instanceof SamplePickupError) throw err;
    logger.error(`${LOG} ${order.orderNumber} payment could not start: ${err.message}`);
    throw new SamplePickupError('Payment could not start. Please try again.', {
      status: 502, code: 'PAYMENT_UNAVAILABLE', details: { orderId: String(order._id) }
    });
  }
}

/**
 * Creates the order, then opens a payment or confirms it for cash. `expectedTotal` is what the customer saw: if the
 * price or the courier's rate changed since, nothing is created and the new quote is returned.
 */
async function createOrder({ user, items, pincode, address: rawAddress, expectedTotal, clientRequestId, paymentMethod }) {
  assertAvailable();
  assertPaymentMethod(paymentMethod);
  const phone = getVerifiedPhone(user);
  const requestId = String(clientRequestId || '');
  if (!/^[\w-]{16,64}$/.test(requestId)) {
    throw new SamplePickupError('Please reload the page and try again.', { code: 'INVALID_REQUEST_ID' });
  }

  const existing = await SamplePickupOrder.findOne({ user: user._id, clientRequestId: requestId });
  if (existing) {
    logger.info(`${LOG} ${existing.orderNumber} create request repeated`);
    return PAYABLE.includes(existing.status) ? beginPayment(existing) : { order: toCustomerView(existing), payment: null };
  }

  const quote = await buildQuote({ items, pincode });
  const address = readAddress(rawAddress, quote);
  if (!sameMoney(expectedTotal, quote.amounts.total)) {
    throw new SamplePickupError('The charge has changed. Please check the new total.', {
      status: 409, code: 'PRICE_CHANGED', details: { quote: toQuoteView(quote) }
    });
  }

  const orderNumber = `SA-${String(await SamplePickupCounter.next('order')).padStart(4, '0')}`;
  let order;
  try {
    order = await SamplePickupOrder.create({
      orderNumber,
      user: user._id,
      clientRequestId: requestId,
      phone,
      address,
      items: quote.items,
      sampleCount: quote.items.reduce((sum, i) => sum + i.quantity, 0),
      amounts: quote.amounts,
      statusHistory: [historyEntry('awaiting_payment', { source: 'customer' })],
      shipment: {
        provider: config.courierProvider,
        weightGm: quote.parcel.weightGm,
        chargeableWeightGm: quote.parcel.chargeableWeightGm,
        lengthCm: quote.parcel.lengthCm,
        widthCm: quote.parcel.widthCm,
        heightCm: quote.parcel.heightCm,
        fragile: quote.parcel.fragile
      }
    });
  } catch (err) {
    // Two identical requests raced: the other one created the order.
    if (err.code !== 11000) throw err;
    order = await SamplePickupOrder.findOne({ user: user._id, clientRequestId: requestId });
    if (!order) throw err;
  }
  logger.info(`${LOG} ${order.orderNumber} created user=${user._id} samples=${order.sampleCount} total=${order.amounts.total}`);

  if (user.name === DEFAULT_NAME) {
    await User.updateOne({ _id: user._id, name: DEFAULT_NAME }, { $set: { name: address.name } });
  }
  return beginPayment(order);
}

async function retryPayment(id, user, paymentMethod) {
  assertAvailable();
  assertPaymentMethod(paymentMethod);
  const order = await findOrder(id, user);
  if (!PAYABLE.includes(order.status)) {
    throw new SamplePickupError('This pickup can no longer be paid for.', { status: 409, code: 'NOT_PAYABLE' });
  }
  return beginPayment(order);
}

/**
 * Asks the gateway about this order's payment, stores the answer and books the courier if it was
 * paid. `check(provider, order)` returns what verifyPayment does. Safe to call repeatedly.
 */
async function settlePayment(orderId, check) {
  const result = await withLock(orderId, async (order) => {
    if (order.payment.paidAt) return { order };
    const provider = getPaymentProvider(order.payment.provider);
    if (!provider) throw new SamplePickupError('Payment is not available right now.', { status: 503, code: 'PAYMENT_UNAVAILABLE' });

    let verified;
    try {
      verified = await check(provider, order);
    } catch (err) {
      logger.error(`${LOG} ${order.orderNumber} payment check failed: ${err.message}`);
      throw paymentUnconfirmed();
    }

    if (verified.pending) return { order, pending: true };
    if (verified.open) return { order };
    if (!verified.paid) {
      const failed = order.status === 'payment_failed' ? null
        : await transition(order._id, PAYABLE, 'payment_failed', { source: 'payment' }, { 'payment.status': 'failed' });
      return { order: failed || order };
    }
    if (!sameMoney(verified.amount, order.amounts.total)) {
      logger.error(`${LOG} ${order.orderNumber} paid ${verified.amount} but total is ${order.amounts.total}`);
      await SamplePickupOrder.updateOne({ _id: order._id }, { $unset: { 'payment.checkUntil': 1 } });
      await alertStaff(order, 'Payment amount does not match', 'The amount paid differs from the order total. Check the payment gateway.');
      throw new SamplePickupError('The payment needs a manual check. Our team has been told.', { status: 409, code: 'AMOUNT_MISMATCH' });
    }

    const paidFields = { 'payment.paidAt': new Date(), 'payment.providerPaymentId': verified.providerPaymentId };
    const paid = await transition(order._id, PAYABLE, 'paid', { source: 'payment' }, {
      ...paidFields,
      'payment.status': 'paid',
      'shipment.state': 'pending',
      'shipment.reference': order.orderNumber,
      'shipment.nextAttemptAt': new Date()
    });
    if (paid) return { order: paid, book: true };

    // The booking closed while the customer was paying: give the money back.
    const late = await SamplePickupOrder.findOneAndUpdate(
      { _id: order._id },
      { $set: { ...paidFields, 'payment.status': 'refund_pending', 'payment.nextRefundAt': new Date() } },
      { new: true }
    );
    logger.warn(`${LOG} ${order.orderNumber} was paid after it closed; refunding`);
    return { order: late, refund: true };
  });

  if (result.book) {
    // Neither throws, and the customer should not wait on WhatsApp or the courier.
    notifyCustomer(result.order, 'confirmed');
    bookPickup(result.order._id);
  } else if (result.refund) {
    await processRefund(result.order._id);
  }
  return result;
}

const paymentUnconfirmed = () => new SamplePickupError(
  'We could not confirm the payment yet. If money was taken, it will show here shortly. Do not pay again.',
  { status: 502, code: 'PAYMENT_CHECK_FAILED' }
);

/** The customer's app says the payment window has closed. The gateway decides what happened. */
async function confirmPayment(id, user, payload) {
  for (let attempt = 1; ; attempt++) {
    const found = await findOrder(id, user);
    if (found.payment.paidAt) return toCustomerView(found);
    try {
      const { pending } = await settlePayment(found._id, (provider, order) => provider.verifyPayment(order, payload));
      if (pending) throw paymentUnconfirmed();
      return toCustomerView(await findOrder(id, user));
    } catch (err) {
      // The gateway's webhook often arrives at the same moment and is settling this order.
      if (err.code !== 'ORDER_BUSY' || attempt === 8) throw err;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

const canCheckPayment = (order) =>
  Boolean(order.payment.sessionIds?.length && getPaymentProvider(order.payment.provider)?.checkPayment);

/** Payment and refund updates. Each one only prompts a check with the gateway itself. */
async function handlePaymentWebhook(req) {
  const provider = getPaymentProvider();
  if (!provider?.verifyWebhook?.(req)) {
    logger.warn(`${LOG} payment webhook refused: bad or missing signature`);
    throw new SamplePickupError('Not authorised', { status: 401, code: 'BAD_WEBHOOK_SIGNATURE' });
  }
  const event = provider.parseWebhook(req.body);
  const match = event?.sessionId ? { 'payment.sessionIds': event.sessionId }
    : event?.paymentId ? { 'payment.providerPaymentId': event.paymentId } : null;
  const order = match && await SamplePickupOrder.findOne({ ...match, 'payment.provider': provider.name });
  if (!order) return { matched: false }; // the account may take other payments too
  logger.info(`${LOG} payment webhook ${order.orderNumber} ${event.type}`);
  // Not awaited: the gateway expects a quick answer, and the reconciler repeats a failed check.
  applyPaymentEvent(order, event).catch((err) =>
    logger.warn(`${LOG} ${order.orderNumber} payment webhook not applied: ${err.message}`));
  return { matched: true };
}

async function applyPaymentEvent(order, event) {
  if (event.kind === 'refund') {
    if (order.payment.status === 'refund_pending') await processRefund(order._id);
  } else if (!order.payment.paidAt) {
    await settlePayment(order._id, (provider, current) => provider.checkPayment(current));
  } else if (event.succeeded && event.paymentId !== order.payment.providerPaymentId) {
    const { modifiedCount } = await SamplePickupOrder.updateOne(
      { _id: order._id, 'payment.extraPaymentIds': { $ne: event.paymentId } },
      { $push: { 'payment.extraPaymentIds': event.paymentId } }
    );
    if (modifiedCount) {
      logger.error(`${LOG} ${order.orderNumber} was paid twice; extra payment ${event.paymentId}`);
      await alertStaff(order, 'Order paid twice', `Refund payment ${event.paymentId} in the payment gateway.`);
    }
  }
}

async function listForCustomer(user, query) {
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || 10, 1), 50);
  const filter = { user: user._id };
  const [rows, total] = await Promise.all([
    SamplePickupOrder.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .select('-courierEvents -notifications').lean(),
    SamplePickupOrder.countDocuments(filter)
  ]);
  return { data: rows.map(toCustomerView), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

const getForCustomer = async (id, user) => toCustomerView(await findOrder(id, user));

/** The customer's last few different pickup addresses, newest first. */
async function listAddresses(user) {
  const orders = await SamplePickupOrder.find({ user: user._id }).sort({ createdAt: -1 }).limit(30).select('address').lean();
  const seen = new Map();
  for (const { address } of orders) {
    const key = [address.name, address.line, address.city, address.pincode].join('|').toLowerCase();
    if (!seen.has(key)) seen.set(key, address);
    if (seen.size === 4) break;
  }
  return [...seen.values()];
}

// ── Courier booking ─────────────────────────────────────────────────────────

const backoff = (attempt, baseMinutes) => new Date(Date.now() + baseMinutes * 2 ** (attempt - 1) * 60 * 1000);

const isAddressOnHold = (order) => order.shipment.state === 'on_hold' && ['paid', 'pickup_failed'].includes(order.status);

/**
 * The address to give the courier, in English. Converted once and stored, so a repeated booking
 * attempt does not pay for it again. Returns null after putting the order on hold for staff.
 */
async function getCourierAddress(order) {
  const { name, line, landmark, city, state, pincode } = order.address;
  const typed = { name, line, landmark, city };
  let english = order.courierAddress ? pickFields(order.courierAddress) : null;
  if (!english) {
    try {
      english = await convertAddress(typed);
    } catch (err) {
      logger.error(`${LOG} ${order.orderNumber} address not converted: ${err.message}`);
      await SamplePickupOrder.updateOne({ _id: order._id }, {
        $set: { 'shipment.state': 'on_hold', 'shipment.addressProblem': String(err.message).slice(0, 400) },
        $unset: { 'shipment.nextAttemptAt': 1 }
      });
      await alertStaff(order, 'Address needs English', 'The address could not be converted to English, so no courier is booked yet. Open Sample Pickups to type it in.');
      return null;
    }
    if (english) {
      await SamplePickupOrder.updateOne({ _id: order._id }, { $set: { courierAddress: { ...english, source: 'automatic', at: new Date() } } });
      logger.info(`${LOG} ${order.orderNumber} address converted to English`);
    }
  }
  return { ...(english || typed), state, pincode };
}

/** Books the courier for a confirmed order. Never throws: failures are stored and retried. */
async function bookPickup(orderId) {
  try {
    const booked = await withLock(orderId, async (order) => {
      if (order.shipment.state !== 'pending' || !['paid', 'pickup_failed'].includes(order.status)) return null;
      const address = await getCourierAddress(order);
      if (!address) return null;
      const courier = getCourier(order.shipment.provider);
      const attempts = order.shipment.attempts + 1;
      try {
        if (!courier) throw new Error('No courier is configured');
        // An earlier attempt may have reached the courier even though we got no answer.
        const earlier = attempts > 1 ? await courier.findByReference(order.shipment.reference).catch(() => null) : null;
        const { waybill } = earlier || await courier.createPickup({ order, address, reference: order.shipment.reference });

        await SamplePickupOrder.updateOne({ _id: order._id }, {
          $set: { 'shipment.waybill': waybill, 'shipment.state': 'booked', 'shipment.attempts': attempts, 'shipment.bookedAt': new Date() },
          $unset: { 'shipment.nextAttemptAt': 1, 'shipment.lastError': 1 }
        });
        return transition(order._id, ['paid', 'pickup_failed'], 'pickup_booked', { source: 'courier', note: `Waybill ${waybill}` });
      } catch (err) {
        const exhausted = err.permanent || attempts >= config.bookingMaxAttempts;
        logger.error(`${LOG} ${order.orderNumber} courier booking attempt ${attempts} failed: ${err.message}`);
        await SamplePickupOrder.updateOne({ _id: order._id }, {
          $set: {
            'shipment.attempts': attempts,
            'shipment.state': exhausted ? 'failed' : 'pending',
            'shipment.lastError': String(err.message).slice(0, 400),
            'shipment.nextAttemptAt': exhausted ? null : backoff(attempts, 5)
          }
        });
        if (attempts === 1 || exhausted) {
          await alertStaff(order, 'Courier pickup not booked', exhausted
            ? 'The courier could not be booked. Open Sample Pickups to try again or cancel.'
            : 'The first booking attempt failed and will be tried again automatically.');
        }
        return null;
      }
    });
    return Boolean(booked);
  } catch (err) {
    if (err.code !== 'ORDER_BUSY') logger.error(`${LOG} booking ${orderId} failed: ${err.message}`, { stack: err.stack });
    return false;
  }
}

function canRetryPickup(order) {
  if (isAddressOnHold(order)) return false; // the address comes first
  if (order.status === 'pickup_failed') return true;
  return order.status === 'paid' && ['pending', 'failed'].includes(order.shipment.state);
}

/** Staff: book the courier again, after a failed booking or a failed visit. */
async function retryPickup(id, actor) {
  const order = await findOrder(id);
  if (!canRetryPickup(order)) {
    throw new SamplePickupError('This order does not need a new pickup.', { status: 409, code: 'NOT_RETRYABLE' });
  }
  await withLock(order._id, async (current) => {
    if (!canRetryPickup(current)) return;
    const set = { 'shipment.state': 'pending', 'shipment.attempts': 0, 'shipment.nextAttemptAt': new Date() };
    const update = { $set: set };
    if (current.status === 'pickup_failed') {
      // The old waybill is closed, and the courier needs a reference it has not seen.
      const sequence = current.shipment.sequence + 1;
      set['shipment.sequence'] = sequence;
      set['shipment.reference'] = `${current.orderNumber}-${sequence}`;
      if (current.shipment.waybill) update.$push = { 'shipment.previousWaybills': current.shipment.waybill };
      update.$unset = { 'shipment.waybill': 1 };
    } else {
      // Keeps the same reference, so a booking that did go through is found, not duplicated.
      set['shipment.attempts'] = 1;
    }
    await SamplePickupOrder.updateOne({ _id: current._id }, update);
  });
  logger.info(`${LOG} ${order.orderNumber} pickup retried by ${actor._id}`);
  await bookPickup(order._id);
  return getForStaff(id);
}

/**
 * Staff: release an order whose address is on hold, then book the courier. With `rawAddress` that
 * English address is used; without it the automatic conversion is tried again.
 */
async function releaseAddress(id, actor, rawAddress = null) {
  let courierAddress = null;
  if (rawAddress) {
    const english = pickFields(rawAddress);
    const problem = findProblem(english);
    if (problem) throw new SamplePickupError(problem, { code: 'INVALID_ADDRESS' });
    courierAddress = { ...english, source: 'staff', byName: actor.name || '', at: new Date() };
  }
  const order = await findOrder(id);
  await withLock(order._id, async (current) => {
    if (!isAddressOnHold(current)) {
      throw new SamplePickupError('This address is no longer waiting. Refresh and try again.', { status: 409, code: 'ADDRESS_NOT_ON_HOLD' });
    }
    await SamplePickupOrder.updateOne({ _id: current._id }, {
      $set: { 'shipment.state': 'pending', 'shipment.nextAttemptAt': new Date(), ...(courierAddress ? { courierAddress } : {}) },
      $unset: { 'shipment.addressProblem': 1 }
    });
  });
  logger.info(`${LOG} ${order.orderNumber} address ${courierAddress ? 'typed in English' : 'conversion retried'} by ${actor._id}`);
  await bookPickup(order._id);
  return getForStaff(id);
}

// ── Courier updates ─────────────────────────────────────────────────────────

const NOTIFY_ON = {
  courier_on_the_way: ['courier_on_the_way'],
  picked_up: ['picked_up'],
  in_transit: ['picked_up'], // sent here only if the pickup scan itself never reached us
  received: ['received'],
  pickup_failed: ['pickup_failed']
};

/** Stores one courier scan and moves the order if it is a step forward. Duplicates are no-ops. */
async function applyCourierEvent(event, source) {
  const order = await SamplePickupOrder.findOne({
    $or: [
      { 'shipment.waybill': event.waybill },
      ...(event.reference ? [{ 'shipment.reference': event.reference }] : [])
    ]
  }).select('orderNumber status').lean();
  if (!order) {
    logger.warn(`${LOG} courier update for unknown waybill ${event.waybill} ignored`);
    return { matched: false };
  }

  const key = crypto.createHash('sha256')
    .update([event.waybill, event.statusType, event.status, event.at.toISOString()].join('|'))
    .digest('hex');
  const { stage, ...scan } = event;
  const recorded = await SamplePickupOrder.updateOne(
    { _id: order._id, 'courierEvents.key': { $ne: key } },
    { $push: { courierEvents: { $each: [{ ...scan, key, source }], $slice: -MAX_EVENTS } } }
  );

  // A repeated scan is still applied: the first delivery may have failed half way.
  const from = COURIER_TRANSITIONS[stage];
  const updated = from && await transition(order._id, from, stage, {
    source: 'courier',
    note: [event.status, event.location].filter(Boolean).join(', ')
  });
  if (updated) {
    // Not awaited: the courier expects a quick answer to its webhook.
    for (const name of NOTIFY_ON[stage] || []) notifyCustomer(updated, name);
    if (stage === 'pickup_failed') {
      await alertStaff(updated, 'Courier could not collect samples', 'Book the pickup again or cancel the order.');
    }
    if (stage === 'lost') await alertStaff(updated, 'Samples reported lost', 'The courier reported this parcel as lost.');
  } else if (recorded.modifiedCount && ['cancelled', 'refunded'].includes(order.status) && ['picked_up', 'in_transit'].includes(stage)) {
    await alertStaff(order, 'Cancelled pickup was collected', 'The courier collected samples for a cancelled order.');
  }
  return { matched: true, changed: Boolean(updated) };
}

async function handleCourierWebhook(req) {
  const courier = getCourierForWebhook(req);
  if (!courier) {
    logger.warn(`${LOG} courier webhook refused: bad or missing secret`);
    throw new SamplePickupError('Not authorised', { status: 401, code: 'BAD_WEBHOOK_SECRET' });
  }
  const event = courier.parseWebhook(req.body);
  if (!event) {
    logger.warn(`${LOG} courier webhook had no shipment status`);
    return { matched: false };
  }
  logger.info(`${LOG} courier webhook waybill=${event.waybill} ${event.statusType}/${event.status}`);
  return applyCourierEvent(event, 'webhook');
}

async function pollCourier(order) {
  const courier = getCourier(order.shipment?.provider);
  if (!courier || !order.shipment?.waybill) return;
  await SamplePickupOrder.updateOne({ _id: order._id }, { $set: { 'shipment.lastTrackedAt': new Date() } });
  const event = await courier.track(order);
  if (event) await applyCourierEvent(event, 'poll');
}

// ── Cancel & refund ─────────────────────────────────────────────────────────

async function cancelOrder(id, { user = null, actor, source, reason = '' }) {
  const found = await findOrder(id, user);
  const tooLate = () => new SamplePickupError(
    'This pickup can no longer be cancelled because the courier has collected the samples.',
    { status: 409, code: 'NOT_CANCELLABLE' }
  );
  if (['cancelled', 'refunded'].includes(found.status)) return found;
  if (!CANCELLABLE.includes(found.status)) throw tooLate();

  const cancelled = await withLock(found._id, async (order) => {
    if (!CANCELLABLE.includes(order.status)) throw tooLate();
    const { shipment } = order;
    const courier = getCourier(shipment.provider);

    // A timed-out booking may exist at the courier without us knowing its waybill.
    let waybill = shipment.state === 'booked' ? shipment.waybill : null;
    const mayBeBooked = !waybill && shipment.attempts > 0 &&
      ['paid', 'pickup_booked', 'courier_on_the_way'].includes(order.status);
    try {
      if (mayBeBooked && courier) waybill = (await courier.findByReference(shipment.reference))?.waybill || null;
      if (waybill && order.status !== 'pickup_failed') {
        if (!courier) throw new Error('No courier is configured');
        await courier.cancelPickup(waybill);
      }
    } catch (err) {
      logger.error(`${LOG} ${order.orderNumber} courier cancellation failed: ${err.message}`);
      throw new SamplePickupError(
        err.permanent
          ? 'The courier could not stop this pickup. If they arrive, do not hand over the samples, then cancel again.'
          : 'The courier did not respond, so the pickup is still booked. Please try again in a few minutes.',
        { status: 409, code: 'COURIER_REFUSED_CANCEL' }
      );
    }

    const paid = Boolean(order.payment.paidAt);
    const result = await transition(order._id, CANCELLABLE, 'cancelled', { source, note: reason, actor }, {
      cancelReason: reason,
      'shipment.state': waybill ? 'cancelled' : 'none',
      ...(paid ? { 'payment.status': 'refund_pending', 'payment.nextRefundAt': new Date() } : {}),
      ...(order.payment.status === 'cash_due' ? { 'payment.status': 'cancelled' } : {})
    });
    if (!result) throw tooLate();
    return result;
  });

  if (cancelled.payment.status === 'refund_pending') await processRefund(cancelled._id);
  notifyCustomer(cancelled, 'cancelled');
  return findOrder(id);
}

/** Returns the full payment. Never throws: failures are stored and retried. */
async function processRefund(orderId) {
  try {
    await withLock(orderId, async (order) => {
      if (order.payment.status !== 'refund_pending') return;
      const attempts = order.payment.refundAttempts + 1;
      try {
        const provider = getPaymentProvider(order.payment.provider);
        if (!provider) throw new Error(`Payment provider "${order.payment.provider}" is not available`);
        const { providerRefundId, pending } = await provider.refund(order);
        if (pending) {
          // Accepted but not finished. The next call looks at this refund instead of making another.
          await SamplePickupOrder.updateOne({ _id: order._id }, {
            $set: { 'payment.providerRefundId': providerRefundId, 'payment.nextRefundAt': new Date(Date.now() + REFUND_CHECK_MS) },
            $unset: { 'payment.lastError': 1 }
          });
          return;
        }
        const refundFields = {
          'payment.status': 'refunded',
          'payment.providerRefundId': providerRefundId,
          'payment.refundedAt': new Date(),
          'payment.refundAttempts': attempts
        };
        const updated = await transition(order._id, ['cancelled'], 'refunded', { source: 'payment' }, refundFields);
        if (!updated) await SamplePickupOrder.updateOne({ _id: order._id }, { $set: refundFields });
      } catch (err) {
        const exhausted = attempts >= MAX_REFUND_ATTEMPTS;
        logger.error(`${LOG} ${order.orderNumber} refund attempt ${attempts} failed: ${err.message}`);
        await SamplePickupOrder.updateOne({ _id: order._id }, {
          $set: {
            'payment.status': exhausted ? 'refund_failed' : 'refund_pending',
            'payment.refundAttempts': attempts,
            'payment.nextRefundAt': exhausted ? null : backoff(attempts, 10),
            'payment.lastError': String(err.message).slice(0, 400)
          },
          // That refund is over, so the next attempt has to make a new one.
          ...(err.refundEnded ? { $unset: { 'payment.providerRefundId': 1 } } : {})
        });
        if (exhausted) await alertStaff(order, 'Refund failed', 'The refund could not be made automatically. Check the payment gateway.');
      }
    });
  } catch (err) {
    if (err.code !== 'ORDER_BUSY') logger.error(`${LOG} refund ${orderId} failed: ${err.message}`, { stack: err.stack });
  }
}

async function retryRefund(id, actor) {
  const order = await SamplePickupOrder.findOneAndUpdate(
    { _id: (await findOrder(id))._id, 'payment.status': 'refund_failed' },
    { $set: { 'payment.status': 'refund_pending', 'payment.refundAttempts': 0, 'payment.nextRefundAt': new Date() } },
    { new: true }
  );
  if (!order) throw new SamplePickupError('This order has no failed refund.', { status: 409, code: 'NO_FAILED_REFUND' });
  logger.info(`${LOG} ${order.orderNumber} refund retried by ${actor._id}`);
  await processRefund(order._id);
  return getForStaff(id);
}

// ── Staff ───────────────────────────────────────────────────────────────────

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function buildListFilter({ status, attention, search, from, to }, { includeStatus = true } = {}) {
  const and = [];
  if (includeStatus && attention === 'true') {
    and.push({ $or: [
      { status: { $in: ['pickup_failed', 'lost'] } },
      { 'shipment.state': { $in: ['failed', 'on_hold'] }, status: 'paid' },
      { 'payment.status': 'refund_failed' }
    ] });
  } else if (includeStatus && SamplePickupOrder.STATUSES.includes(status)) {
    and.push({ status });
  }
  // Date filters are calendar days in India, whatever the server's own time zone is.
  const createdAt = {};
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(from || ''))) createdAt.$gte = new Date(`${from}T00:00:00+05:30`);
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(to || ''))) createdAt.$lte = new Date(`${to}T23:59:59.999+05:30`);
  const validDates = Object.values(createdAt).every((d) => !Number.isNaN(d.getTime()));
  if (Object.keys(createdAt).length && validDates) and.push({ createdAt });

  const term = String(search || '').trim().slice(0, 80);
  if (term) {
    const rx = new RegExp(escapeRegex(term), 'i');
    and.push({ $or: [
      { orderNumber: rx }, { 'address.name': rx }, { 'address.city': rx },
      { 'address.pincode': rx }, { phone: rx }, { 'shipment.waybill': rx }
    ] });
  }
  return and.length ? { $and: and } : {};
}

async function listForStaff(query) {
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || 20, 1), 100);
  const filter = buildListFilter(query);
  const [rows, total] = await Promise.all([
    SamplePickupOrder.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .select('-courierEvents -notifications').lean(),
    SamplePickupOrder.countDocuments(filter)
  ]);
  return { data: rows.map((row) => toStaffView(row)), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

async function getSummary(query) {
  const filter = buildListFilter(query, { includeStatus: false });
  const [groups, attention] = await Promise.all([
    SamplePickupOrder.aggregate([{ $match: filter }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    SamplePickupOrder.countDocuments(buildListFilter({ ...query, attention: 'true' }))
  ]);
  const byStatus = Object.fromEntries(SamplePickupOrder.STATUSES.map((s) => [s, 0]));
  for (const { _id, count } of groups) byStatus[_id] = count;
  return {
    total: groups.reduce((sum, g) => sum + g.count, 0),
    attention,
    byStatus,
    settings: {
      available: isAvailable(),
      blockers: getBlockers(),
      courier: config.courierProvider,
      paymentOn: config.paymentOn === true,
      paymentGateway: config.paymentGateway,
      addressConversion: Boolean(config.sarvamApiKey),
      ...getTestFlags(),
      messageStatuses: MANUAL_STATUSES.filter((status) => config.whatsapp.templates[status]),
      sampleTypes: getCatalogue()
    }
  };
}

const getForStaff = async (id) => toStaffView((await findOrder(id)).toObject(), { detail: true });

async function setStatusByStaff(id, { status, notify }, actor) {
  if (!MANUAL_STATUSES.includes(status)) {
    throw new SamplePickupError('This status cannot be set by hand.', { code: 'INVALID_STATUS' });
  }
  const order = await findOrder(id);
  // Locked so a courier booking in progress cannot finish on top of the new status.
  const updated = await withLock(order._id, async (current) =>
    manualStatusesFor(current).includes(status)
      ? transition(current._id, [current.status], status, { source: 'staff', actor })
      : null);
  if (!updated) {
    throw new SamplePickupError('This order cannot be moved to that status. Refresh and try again.', { status: 409, code: 'STATUS_CONFLICT' });
  }
  logger.info(`${LOG} ${order.orderNumber} set to ${status} by ${actor._id} (notify=${notify !== false})`);
  // Awaited, unlike courier updates, so the screen can show whether the message went out.
  if (notify !== false) await notifyCustomer(updated, status, { resend: true });
  return getForStaff(id);
}

/** Staff: the customer has paid a cash-on-delivery order. */
async function recordCash(id, actor) {
  const order = await findOrder(id);
  // Locked so the status cannot move back to a cancellable stage at the same moment.
  const updated = await withLock(order._id, () => SamplePickupOrder.findOneAndUpdate(
    { _id: order._id, 'payment.status': 'cash_due', status: { $in: CASH_RECORDABLE } },
    { $set: { 'payment.status': 'paid', 'payment.paidAt': new Date(), 'payment.cashReceivedBy': actor.name || '' } },
    { new: true }
  ));
  if (!updated) {
    throw new SamplePickupError('Cash cannot be recorded for this order now. Refresh and try again.', { status: 409, code: 'CASH_NOT_DUE' });
  }
  logger.info(`${LOG} ${order.orderNumber} cash ₹${order.amounts.total} recorded by ${actor._id}`);
  return getForStaff(id);
}

async function cancelByStaff(id, actor, reason) {
  await cancelOrder(id, { actor, source: 'staff', reason: String(reason || '').trim().slice(0, 200) });
  return getForStaff(id);
}

async function cancelByCustomer(id, user) {
  return toCustomerView(await cancelOrder(id, { user, actor: user, source: 'customer' }));
}

async function refreshFromCourier(id) {
  const order = await findOrder(id);
  if (!order.shipment.waybill || !WITH_COURIER.includes(order.status)) {
    throw new SamplePickupError('There is no active courier pickup to check.', { status: 409, code: 'NOT_TRACKABLE' });
  }
  try {
    await pollCourier(order);
  } catch (err) {
    logger.error(`${LOG} ${order.orderNumber} tracking failed: ${err.message}`);
    throw new SamplePickupError('The courier did not respond. Please try again in a few minutes.', { status: 502, code: 'COURIER_UNAVAILABLE' });
  }
  return getForStaff(id);
}

// ── Reconcile ───────────────────────────────────────────────────────────────

/** Finishes whatever a restart, a lost webhook or a provider outage left half done. */
async function reconcile() {
  const now = new Date();
  const counts = { checked: 0, expired: 0, booked: 0, refunded: 0, tracked: 0 };

  // Before closing unpaid orders, so one that was paid is never closed.
  const toCheck = await SamplePickupOrder.find({ 'payment.checkUntil': { $ne: null }, 'payment.paidAt': null })
    .sort({ 'payment.checkUntil': 1 }).limit(100);
  for (const order of toCheck) {
    counts.checked++;
    const overdue = now - order.payment.checkUntil;
    const stop = () => SamplePickupOrder.updateOne({ _id: order._id }, { $unset: { 'payment.checkUntil': 1 } });
    try {
      const { pending } = await settlePayment(order._id, (provider, current) => provider.checkPayment(current));
      if (pending ? overdue < PAYMENT_CHECK_LIMIT_MS : overdue < 0) continue;
      if (pending) await alertStaff(order, 'Payment still not settled', 'Check this payment in the payment gateway.');
      await stop();
    } catch (err) {
      logger.warn(`${LOG} ${order.orderNumber} payment not checked: ${err.message}`);
      if (overdue < PAYMENT_CHECK_LIMIT_MS) continue;
      await alertStaff(order, 'Payment could not be checked', 'Check in the payment gateway whether this order was paid.');
      await stop();
    }
  }

  const stale = await SamplePickupOrder.find({
    status: { $in: PAYABLE },
    createdAt: { $lt: new Date(now.getTime() - config.unpaidExpiryMinutes * 60 * 1000) },
    'payment.checkUntil': null
  }).select('_id').limit(200).lean();
  for (const { _id } of stale) {
    if (await transition(_id, PAYABLE, 'cancelled', { source: 'system', note: 'Not paid in time' }, { cancelReason: 'Not paid in time' })) counts.expired++;
  }

  const toBook = await SamplePickupOrder.find({
    'shipment.state': 'pending', 'shipment.nextAttemptAt': { $lte: now }, status: { $in: ['paid', 'pickup_failed'] }
  }).select('_id').limit(50).lean();
  for (const { _id } of toBook) if (await bookPickup(_id)) counts.booked++;

  const toRefund = await SamplePickupOrder.find({
    'payment.status': 'refund_pending', 'payment.nextRefundAt': { $lte: now }
  }).select('_id').limit(50).lean();
  for (const { _id } of toRefund) { await processRefund(_id); counts.refunded++; }

  const quietSince = new Date(now.getTime() - 2 * 60 * 60 * 1000);
  const toTrack = await SamplePickupOrder.find({
    'shipment.state': 'booked',
    // The test courier moves a stage on every check, so only staff trigger it, by hand.
    'shipment.provider': { $ne: 'test' },
    status: { $in: WITH_COURIER },
    $or: [{ 'shipment.lastTrackedAt': null }, { 'shipment.lastTrackedAt': { $lt: quietSince } }]
  }).sort({ 'shipment.lastTrackedAt': 1 }).limit(50);
  for (const order of toTrack) {
    try {
      await pollCourier(order);
      counts.tracked++;
    } catch (err) {
      logger.warn(`${LOG} ${order.orderNumber} tracking failed: ${err.message}`);
    }
  }

  if (Object.values(counts).some(Boolean)) logger.info(`${LOG} Reconciled ${JSON.stringify(counts)}`);
}

module.exports = {
  isAvailable,
  logAvailability,
  getPublicConfig,
  getQuote,
  createOrder,
  retryPayment,
  confirmPayment,
  listForCustomer,
  getForCustomer,
  listAddresses,
  cancelByCustomer,
  listForStaff,
  getSummary,
  getForStaff,
  retryPickup,
  releaseAddress,
  retryRefund,
  setStatusByStaff,
  recordCash,
  cancelByStaff,
  refreshFromCourier,
  handleCourierWebhook,
  handlePaymentWebhook,
  reconcile
};
