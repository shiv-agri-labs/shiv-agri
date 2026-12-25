/**
 * Pure helpers for pickup orders: money, parcel size and item validation.
 * Amounts are rupees with two decimals; arithmetic is done in paise to avoid float drift.
 */
const config = require('../config/samplePickup');

const VOLUMETRIC_CM3_PER_GM = 5; // L × W × H (cm) / 5000 = kg

const toPaise = (rupees) => Math.round(Number(rupees) * 100);
const fromPaise = (paise) => Math.round(paise) / 100;
const addMoney = (...amounts) => fromPaise(amounts.reduce((sum, a) => sum + toPaise(a), 0));
const multiplyMoney = (amount, quantity) => fromPaise(toPaise(amount) * quantity);
const sameMoney = (a, b) => toPaise(a) === toPaise(b);

/** Looks up a sample type + test in the catalogue. Returns null when it is not offered. */
function findTest(sampleType, testType) {
  const type = config.sampleTypes.find((t) => t.key === sampleType);
  const test = type?.tests.find((t) => t.key === testType);
  return test ? { type, test } : null;
}

/**
 * Validates requested items and prices them from config. Prices sent by a client are ignored.
 * @returns {{ items: Array, error?: string }}
 */
function priceItems(rawItems) {
  if (!Array.isArray(rawItems) || !rawItems.length || rawItems.length > 20) {
    return { items: [], error: 'Add at least one soil or water sample to continue.' };
  }
  const items = [];
  const perType = {};
  for (const raw of rawItems) {
    const sampleType = String(raw?.sampleType || '');
    const testType = String(raw?.testType || 'standard');
    const quantity = Number(raw?.quantity);
    const match = findTest(sampleType, testType);
    if (!match || !match.test.price) return { items: [], error: 'One of the selected tests is not available.' };
    if (!Number.isInteger(quantity) || quantity < 0) return { items: [], error: 'Enter a whole number of samples.' };
    if (quantity === 0) continue;
    if (items.some((i) => i.sampleType === sampleType && i.testType === testType)) {
      return { items: [], error: 'The same test was added twice.' };
    }
    perType[sampleType] = (perType[sampleType] || 0) + quantity;
    if (perType[sampleType] > config.maxPerType) {
      return { items: [], error: `You can send up to ${config.maxPerType} ${match.type.label.toLowerCase()} samples in one pickup.` };
    }
    items.push({
      sampleType,
      testType,
      label: match.test.label,
      quantity,
      unitPrice: match.test.price,
      lineTotal: multiplyMoney(match.test.price, quantity)
    });
  }
  if (!items.length) return { items: [], error: 'Add at least one soil or water sample to continue.' };
  return { items };
}

/**
 * Parcel for the courier. One BOX_CM cube holds SAMPLES_PER_BOX samples; bigger orders are
 * modelled as the most compact block of such cubes, so volume grows with the sample count.
 */
function buildParcel(items) {
  const samples = items.reduce((sum, i) => sum + i.quantity, 0);
  const deadWeight = items.reduce((sum, i) => {
    const type = config.sampleTypes.find((t) => t.key === i.sampleType);
    return sum + (type?.weightGm || 0) * i.quantity;
  }, 0);
  const cubes = Math.max(1, Math.ceil(samples / config.samplesPerBox));
  const long = Math.ceil(Math.cbrt(cubes) - 1e-9);
  const wide = Math.ceil(Math.sqrt(cubes / long) - 1e-9);
  const high = Math.ceil(cubes / (long * wide));
  const [lengthCm, widthCm, heightCm] = [long, wide, high].map((n) => n * config.boxCm);
  const volumetric = (lengthCm * widthCm * heightCm) / VOLUMETRIC_CM3_PER_GM;
  return {
    weightGm: Math.ceil(deadWeight),
    chargeableWeightGm: Math.ceil(Math.max(deadWeight, volumetric)),
    lengthCm,
    widthCm,
    heightCm,
    fragile: items.some((i) => config.sampleTypes.find((t) => t.key === i.sampleType)?.liquid)
  };
}

/** "2 soil and 1 water" */
function describeItems(items) {
  const parts = config.sampleTypes
    .map((type) => {
      const count = items.filter((i) => i.sampleType === type.key).reduce((sum, i) => sum + i.quantity, 0);
      return count ? `${count} ${type.label.toLowerCase()}` : null;
    })
    .filter(Boolean);
  return parts.join(' and ');
}

/** Adds the display names of a line in both languages. Orders store only the English label. */
function withNames(item) {
  const { sampleType, testType, label, quantity, unitPrice, lineTotal } = item;
  const type = config.sampleTypes.find((t) => t.key === sampleType);
  return {
    sampleType, testType, label, quantity, unitPrice, lineTotal,
    labelGu: findTest(sampleType, testType)?.test.labelGu || label,
    typeLabel: type?.label || sampleType,
    typeLabelGu: type?.labelGu || sampleType
  };
}

module.exports = { withNames, addMoney, sameMoney, priceItems, buildParcel, describeItems };
