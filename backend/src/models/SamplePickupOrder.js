const mongoose = require('mongoose');

/**
 * One home pickup of soil / water samples: what was ordered, what was paid, the courier
 * shipment and every status change.
 *
 * `status` is the customer-facing stage. `payment.status` and `shipment.state` track the two
 * outside systems, so a courier or refund problem is visible without inventing more stages.
 */
const STATUSES = [
  'awaiting_payment', 'payment_failed', 'paid', 'pickup_booked', 'courier_on_the_way',
  'picked_up', 'in_transit', 'received', 'testing', 'report_ready',
  'pickup_failed', 'cancelled', 'refunded', 'lost'
];
// cash_due and cancelled are for cash on delivery (provider "cod"): owed, and no longer owed.
const PAYMENT_STATUSES = ['pending', 'failed', 'paid', 'refund_pending', 'refund_failed', 'refunded', 'cash_due', 'cancelled'];
// on_hold: confirmed, but the address could not be put into English, so staff must do it.
const SHIPMENT_STATES = ['none', 'pending', 'on_hold', 'booked', 'failed', 'cancelled'];

const itemSchema = new mongoose.Schema({
  sampleType: { type: String, required: true },
  testType: { type: String, required: true, default: 'standard' },
  label: { type: String, required: true },
  quantity: { type: Number, required: true, min: 1 },
  unitPrice: { type: Number, required: true, min: 0 },
  lineTotal: { type: Number, required: true, min: 0 }
}, { _id: false });

const addressSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  line: { type: String, required: true, trim: true, maxlength: 200 },
  landmark: { type: String, trim: true, maxlength: 100, default: '' },
  city: { type: String, required: true, trim: true, maxlength: 60 },
  district: { type: String, trim: true, default: '' },
  state: { type: String, required: true },
  pincode: { type: String, required: true }
}, { _id: false });

/** What the courier is told, when that differs from what the customer typed. */
const courierAddressSchema = new mongoose.Schema({
  name: { type: String, required: true },
  line: { type: String, required: true },
  landmark: { type: String, default: '' },
  city: { type: String, required: true },
  source: { type: String, enum: ['automatic', 'staff'], required: true },
  byName: { type: String, default: '' },
  at: { type: Date, default: Date.now }
}, { _id: false });

const historySchema = new mongoose.Schema({
  status: { type: String, required: true },
  at: { type: Date, default: Date.now },
  source: { type: String, enum: ['customer', 'staff', 'courier', 'payment', 'system'], required: true },
  note: { type: String, default: '' },
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  byName: { type: String, default: '' }
}, { _id: false });

const courierEventSchema = new mongoose.Schema({
  key: { type: String, required: true },
  waybill: String,
  statusType: String,
  status: String,
  location: String,
  instructions: String,
  at: Date,
  receivedAt: { type: Date, default: Date.now },
  source: { type: String, enum: ['webhook', 'poll'] }
}, { _id: false });

const notificationSchema = new mongoose.Schema({
  event: { type: String, required: true },
  status: { type: String, enum: ['sending', 'sent', 'failed'], required: true },
  template: String,
  providerMessageId: String,
  error: String,
  at: { type: Date, default: Date.now }
}, { _id: false });

const samplePickupOrderSchema = new mongoose.Schema({
  orderNumber: { type: String, required: true, unique: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // Sent by the app so a double tap or a retried request returns the same order.
  clientRequestId: { type: String, required: true },

  // The verified number of the signed-in account: used for login, pickup and WhatsApp.
  phone: { type: String, required: true },
  address: { type: addressSchema, required: true },
  courierAddress: { type: courierAddressSchema, default: undefined },
  items: { type: [itemSchema], required: true },
  sampleCount: { type: Number, required: true },

  amounts: {
    samples: { type: Number, required: true },
    delivery: { type: Number, required: true },
    total: { type: Number, required: true }
  },

  status: { type: String, enum: STATUSES, default: 'awaiting_payment' },
  statusChangedAt: { type: Date, default: Date.now },
  statusHistory: { type: [historySchema], default: [] },
  cancelReason: { type: String, default: '' },

  payment: {
    provider: String,
    status: { type: String, enum: PAYMENT_STATUSES, default: 'pending' },
    providerOrderId: String,
    sessionIds: { type: [String], default: undefined }, // every checkout opened, oldest first
    checkUntil: Date, // the gateway is asked about this payment until then
    extraPaymentIds: { type: [String], default: undefined }, // paid again after the order was paid
    providerPaymentId: String,
    providerRefundId: String,
    paidAt: Date,
    cashReceivedBy: String, // staff name, cash on delivery only
    refundedAt: Date,
    refundAttempts: { type: Number, default: 0 },
    nextRefundAt: Date,
    lastError: String
  },

  shipment: {
    provider: String,
    state: { type: String, enum: SHIPMENT_STATES, default: 'none' },
    sequence: { type: Number, default: 1 },
    reference: String, // what the courier knows this shipment as; unique per attempt
    waybill: String,
    weightGm: Number,
    chargeableWeightGm: Number,
    lengthCm: Number,
    widthCm: Number,
    heightCm: Number,
    fragile: Boolean,
    attempts: { type: Number, default: 0 },
    nextAttemptAt: Date,
    lastError: String,
    addressProblem: String, // why the address is on hold
    bookedAt: Date,
    lastTrackedAt: Date,
    previousWaybills: { type: [String], default: [] }
  },

  courierEvents: { type: [courierEventSchema], default: [] },
  notifications: { type: [notificationSchema], default: [] },

  // Claim used while talking to the courier or the payment gateway.
  lockToken: String,
  lockedUntil: Date
}, { timestamps: true, collection: 'sample_pickup_orders' });

samplePickupOrderSchema.index({ user: 1, clientRequestId: 1 }, { unique: true });
samplePickupOrderSchema.index({ user: 1, createdAt: -1 });
samplePickupOrderSchema.index({ status: 1, createdAt: -1 });
samplePickupOrderSchema.index({ createdAt: -1 });
samplePickupOrderSchema.index({ 'shipment.waybill': 1 }, { sparse: true });
samplePickupOrderSchema.index({ 'shipment.reference': 1 }, { sparse: true });
samplePickupOrderSchema.index({ 'shipment.state': 1, 'shipment.nextAttemptAt': 1 });
samplePickupOrderSchema.index({ 'payment.status': 1, 'payment.nextRefundAt': 1 });
samplePickupOrderSchema.index({ 'payment.sessionIds': 1 }, { sparse: true });
samplePickupOrderSchema.index({ 'payment.checkUntil': 1 }, { sparse: true });

samplePickupOrderSchema.statics.STATUSES = STATUSES;

module.exports = mongoose.model('SamplePickupOrder', samplePickupOrderSchema);
