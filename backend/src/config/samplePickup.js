/**
 * Home sample pickup settings. Everything here comes from environment variables and is read
 * once at startup. Prices are deliberately NOT stored in the database or editable in the app.
 *
 * The module is available to customers only when SAMPLE_PICKUP_ENABLED=true AND every sample
 * type has a price AND the courier is usable AND there is a way to pay (see `getBlockers`).
 *
 * Delivery and payment are switched separately, whatever NODE_ENV is (values ignore case):
 *   SAMPLE_PICKUP_COURIER          DELHIVERY | TEST   TEST sends nobody and makes up the charge
 *   SAMPLE_PICKUP_PAYMENT          ON | OFF           OFF books without paying; cash is due later
 *   SAMPLE_PICKUP_PAYMENT_GATEWAY  ZOHO | ZOHO_SANDBOX | TEST   used when ON; only ZOHO takes money
 *
 * SARVAM_API_KEY converts Gujarati addresses to English for the courier. Without it bookings
 * stay open, and orders with a Gujarati address wait for staff to type it in English.
 */
const { parseBool } = require('./features');

const num = (value, fallback) => {
  const parsed = Number(value);
  return value !== undefined && value !== null && String(value).trim() !== '' && Number.isFinite(parsed) && parsed > 0
    ? parsed
    : fallback;
};
const text = (value, fallback = '') => {
  const trimmed = String(value ?? '').trim();
  return trimmed || fallback;
};

const guDigits = (value) => String(value).replace(/[0-9]/g, (d) => '૦૧૨૩૪૫૬૭૮૯'[d]);

const env = process.env;
const soilGm = num(env.SAMPLE_PICKUP_WEIGHT_SOIL_GM, 250);
const waterMl = num(env.SAMPLE_PICKUP_WEIGHT_WATER_GM, 250); // 1 ml of water weighs 1 g

/**
 * Catalogue of what can be collected. To offer another test (macro, micro…), add an entry to
 * `tests` with its own price variable and both languages (…Gu is Gujarati); orders store `sampleType` and `testType` on every line.
 */
const SAMPLE_TYPES = [
  {
    key: 'soil',
    label: 'Soil',
    labelGu: 'માટી',
    packing: `Put ${soilGm} g of dry soil in a clean, strong bag. Use one bag for each sample.`,
    packingGu: `${guDigits(soilGm)} ગ્રામ સૂકી માટી ચોખ્ખી અને મજબૂત થેલીમાં ભરો. દરેક સેમ્પલ માટે અલગ થેલી વાપરો.`,
    weightGm: soilGm,
    liquid: false,
    tests: [{
      key: 'standard',
      label: 'Soil test',
      labelGu: 'માટીની ચકાસણી',
      description: 'pH, EC, organic carbon, phosphorus and potash',
      descriptionGu: 'પીએચ, ઈસી, ઓર્ગેનિક કાર્બન, ફોસ્ફરસ અને પોટાશ',
      price: num(env.SAMPLE_PICKUP_PRICE_SOIL, null)
    }]
  },
  {
    key: 'water',
    label: 'Water',
    labelGu: 'પાણી',
    packing: `Fill a clean ${waterMl} ml bottle with water and close it tightly. Use one bottle for each sample.`,
    packingGu: `${guDigits(waterMl)} મિલીની ચોખ્ખી બોટલમાં પાણી ભરીને ઢાંકણું બરાબર બંધ કરો. દરેક સેમ્પલ માટે અલગ બોટલ વાપરો.`,
    weightGm: waterMl,
    liquid: true,
    tests: [{
      key: 'standard',
      label: 'Water test',
      labelGu: 'પાણીની ચકાસણી',
      description: 'pH, EC, calcium and magnesium, sodium, SAR and RSC',
      descriptionGu: 'પીએચ, ઈસી, કેલ્શિયમ અને મેગ્નેશિયમ, સોડિયમ, એસએઆર અને આરએસસી',
      price: num(env.SAMPLE_PICKUP_PRICE_WATER, null)
    }]
  }
];

const templates = {
  confirmed: text(env.WHATSAPP_PICKUP_TEMPLATE_CONFIRMED, 'shiv_agri_pickup_confirmed'),
  // Used instead of `confirmed` for cash orders, which must not say the amount was paid.
  confirmed_cod: text(env.WHATSAPP_PICKUP_TEMPLATE_CONFIRMED_COD, 'shiv_agri_pickup_confirmed_cod'),
  courier_on_the_way: text(env.WHATSAPP_PICKUP_TEMPLATE_ON_THE_WAY, 'shiv_agri_pickup_on_the_way'),
  picked_up: text(env.WHATSAPP_PICKUP_TEMPLATE_PICKED_UP, 'shiv_agri_sample_picked_up'),
  received: text(env.WHATSAPP_PICKUP_TEMPLATE_RECEIVED, 'shiv_agri_sample_received'),
  pickup_failed: text(env.WHATSAPP_PICKUP_TEMPLATE_FAILED, 'shiv_agri_pickup_failed'),
  cancelled: text(env.WHATSAPP_PICKUP_TEMPLATE_CANCELLED, 'shiv_agri_pickup_cancelled')
};

const provider = (value, fallback) => text(value, fallback).toLowerCase();

const config = {
  enabled: parseBool(env.SAMPLE_PICKUP_ENABLED, false),
  isProduction: env.NODE_ENV === 'production',
  sampleTypes: SAMPLE_TYPES,
  maxPerType: num(env.SAMPLE_PICKUP_MAX_PER_TYPE, 20),

  // Packed size: one box of BOX_CM³ holds SAMPLES_PER_BOX samples. Larger orders use a box
  // with the same volume per sample (see utils/samplePickupMath).
  boxCm: num(env.SAMPLE_PICKUP_BOX_CM, 10),
  samplesPerBox: num(env.SAMPLE_PICKUP_SAMPLES_PER_BOX, 3),

  // Unpaid bookings are closed after this long, because the delivery charge can change.
  unpaidExpiryMinutes: num(env.SAMPLE_PICKUP_UNPAID_EXPIRY_MINUTES, 60),
  bookingMaxAttempts: num(env.SAMPLE_PICKUP_BOOKING_MAX_ATTEMPTS, 5),
  reconcileIntervalMs: num(env.SAMPLE_PICKUP_RECONCILE_INTERVAL_MS, 10 * 60 * 1000),

  courierProvider: provider(env.SAMPLE_PICKUP_COURIER, 'delhivery'),
  // null when missing or misspelt: bookings stay closed rather than guessing.
  paymentOn: { on: true, off: false }[provider(env.SAMPLE_PICKUP_PAYMENT)] ?? null,
  paymentGateway: provider(env.SAMPLE_PICKUP_PAYMENT_GATEWAY),

  // Service area. PIN prefixes are a first check; the courier's own state code decides.
  serviceState: { code: 'GJ', name: 'Gujarat', pinPattern: /^3[6-9]\d{4}$/ },

  lab: {
    name: text(env.SAMPLE_PICKUP_LAB_NAME, 'Shiv Agri Consultancy'),
    address: text(env.SAMPLE_PICKUP_LAB_ADDRESS, '306, Nine Square, Golden City-1, Near Zanzarda Chowkdi'),
    city: text(env.SAMPLE_PICKUP_LAB_CITY, 'Junagadh'),
    state: 'Gujarat',
    // No default: Delhivery refuses every quote when this is not a real PIN code.
    pincode: text(env.SAMPLE_PICKUP_LAB_PINCODE),
    phone: text(env.SAMPLE_PICKUP_LAB_PHONE)
  },

  sarvamApiKey: text(env.SARVAM_API_KEY),

  // Used by both ZOHO and ZOHO_SANDBOX, whose values differ.
  zoho: {
    accountId: text(env.ZOHO_PAYMENTS_ACCOUNT_ID),
    apiKey: text(env.ZOHO_PAYMENTS_API_KEY),
    clientId: text(env.ZOHO_PAYMENTS_CLIENT_ID),
    clientSecret: text(env.ZOHO_PAYMENTS_CLIENT_SECRET),
    refreshToken: text(env.ZOHO_PAYMENTS_REFRESH_TOKEN),
    webhookSigningKey: text(env.ZOHO_PAYMENTS_WEBHOOK_SIGNING_KEY)
  },

  delhivery: {
    // Staging and live accept different tokens, so the default follows the environment.
    baseUrl: text(env.DELHIVERY_BASE_URL, env.NODE_ENV === 'production'
      ? 'https://track.delhivery.com'
      : 'https://staging-express.delhivery.com').replace(/\/+$/, ''),
    // Delhivery documents that up-to-date rates come only from the production host.
    rateBaseUrl: text(env.DELHIVERY_RATE_BASE_URL, 'https://track.delhivery.com').replace(/\/+$/, ''),
    token: text(env.DELHIVERY_API_TOKEN),
    rateToken: text(env.DELHIVERY_RATE_API_TOKEN, text(env.DELHIVERY_API_TOKEN)),
    warehouseName: text(env.DELHIVERY_WAREHOUSE_NAME),
    shippingMode: text(env.DELHIVERY_SHIPPING_MODE, 'Surface'),
    webhookSecret: text(env.DELHIVERY_WEBHOOK_SECRET)
  },

  whatsapp: {
    languageCode: text(env.WHATSAPP_PICKUP_TEMPLATE_LANGUAGE, 'en'),
    templates
  }
};

module.exports = config;
