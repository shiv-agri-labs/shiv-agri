const mongoose = require('mongoose');

/** One document per sequence; `next` hands out gap-tolerant, never-repeating numbers. */
const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  value: { type: Number, default: 0 }
}, { collection: 'sample_pickup_counters' });

counterSchema.statics.next = async function next(name) {
  const doc = await this.findOneAndUpdate(
    { _id: name },
    { $inc: { value: 1 } },
    { new: true, upsert: true }
  );
  return doc.value;
};

module.exports = mongoose.model('SamplePickupCounter', counterSchema);
