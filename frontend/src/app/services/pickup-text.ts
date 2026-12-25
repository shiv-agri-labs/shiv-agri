import {
  PICKUP_STATUS_META, PickupAddress, PickupItem, PickupOrder, PickupStatus, describePickupItems, formatPickupAddress
} from './sample-pickup.service';

/**
 * Every word a customer sees on the pickup screens, once per language. A screen shows one
 * language only, so a new sentence goes into both EN and GU; the compiler checks that.
 * Names of tests and packing steps come from the server config instead (labelGu, packingGu…).
 */

type AddressParts = Pick<PickupAddress, 'line' | 'landmark' | 'city' | 'pincode'> & { state?: string };
type StatusText = Record<PickupStatus, { label: string; message: string }>;
/** Stages worded differently for cash on delivery, where nothing has been paid. */
type CashStatusText = Pick<StatusText, 'paid' | 'pickup_failed'>;

const dateFormats = (locale: string) => {
  const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const dateTime = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
  return {
    date: (iso: string) => date.format(new Date(iso)),
    dateTime: (iso: string) => dateTime.format(new Date(iso))
  };
};

const rupees = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const money = (amount: number | null | undefined): string => `₹${rupees.format(amount ?? 0)}`;

const EN = {
  ...dateFormats('en-IN'),

  // Numbers. Order and courier tracking numbers are codes, so they are never converted.
  digits: (value: string | number): string => String(value),
  money,

  // Shared
  brand: 'Shiv Agri sample pickup',
  testDelivery: 'Test delivery: no courier will come, and the delivery charge is not real.',
  testPayment: 'Test payment: no money will be taken.',
  loading: 'Loading…',
  tryAgain: 'Try again',
  back: 'Back',
  continue: 'Continue',
  pleaseWait: 'Please wait…',
  myPickups: 'My pickups',
  bookPickup: 'Book a pickup',
  pay: (amount: number | null | undefined) => `Pay ${money(amount)}`,
  itemLabel: (item: PickupItem): string => item.label,
  typeName: (item: PickupItem): string => item.typeLabel || item.sampleType.charAt(0).toUpperCase() + item.sampleType.slice(1),
  items: (items: PickupItem[]): string => describePickupItems(items),
  address: (address: AddressParts): string => formatPickupAddress(address),
  state: (name: string): string => name,

  // Booking
  loadFailed: 'We could not load the booking page. Check your internet connection and try again.',
  closed: 'Home sample pickup is not open right now. You can still bring your samples to our lab.',
  labAddress: 'See the lab address',
  step: (current: number, total: number) => `Step ${current} of ${total}`,
  samplesTitle: 'What should we collect?',
  samplesLead: 'A courier picks up your samples from home and brings them to our lab.',
  perSample: 'per sample, GST included',
  sampleGroup: (name: string) => `${name} samples`,
  removeOne: (name: string) => `Remove one ${name} sample`,
  addOne: (name: string) => `Add one ${name} sample`,
  checkMyPin: 'Check my PIN code',
  noSamples: 'Add at least one soil or water sample to continue.',
  areaTitle: 'Where are the samples?',
  areaLead: 'We check that the courier collects from your area and what it charges. Pickup is open across Gujarat.',
  pin: 'PIN code',
  checking: 'Checking…',
  checkPin: 'Check PIN code',
  badPin: 'Enter the 6-digit PIN code of the pickup address.',
  available: 'Pickup is available.',
  deliveryCost: 'Delivery to the lab costs',
  phoneTitle: 'Confirm your mobile number',
  phoneLead: 'The courier calls this number, and every update comes to it on WhatsApp.',
  phone: 'Mobile number',
  otp: 'Code from WhatsApp',
  sendCode: 'Send code on WhatsApp',
  verify: 'Verify and continue',
  sendAgain: 'Send again',
  sendAgainIn: (seconds: number) => `Send again in ${seconds}s`,
  badPhone: 'Enter a 10-digit mobile number.',
  badOtp: (length: number) => `Enter the ${length}-digit code we sent on WhatsApp.`,
  addressTitle: 'Pickup address',
  addressLead: 'Add a landmark the courier can find easily.',
  savedAddress: 'Use a saved address',
  name: 'Full name',
  line: 'House, street and village',
  landmark: 'Landmark (optional)',
  city: 'City or taluka',
  review: 'Review booking',
  badAddress: 'Fill in the name, address and city so the courier can find you.',
  reviewTitle: 'Check and pay',
  reviewSamples: 'Samples',
  reviewFrom: 'Collect from',
  reviewPhone: 'Mobile',
  refundRule: 'You can cancel for a full refund until the courier collects your samples. After that the payment is not refundable.',
  cashTitle: 'Check and book',
  cashNote: (total: number | null | undefined) => `With cash on delivery you pay nothing now and ${money(total)} later in cash.`,
  cashCancelRule: 'You can cancel until the courier collects your samples.',
  bookCash: 'Book with cash on delivery',
  notPaid: 'The payment was not completed, so the pickup is not booked yet. You can pay again when you are ready.',
  paymentFailed: 'The payment did not go through. Please try again.',

  // Slip
  slip: 'Sample slip',
  slipLabel: 'Your sample slip',
  draft: 'Draft',
  packets: 'Packets',
  slipEmpty: 'Add a soil or water sample and it appears here.',
  delivery: 'Pickup and delivery',
  pinNeeded: 'PIN needed',
  total: 'Total',
  totalSoFar: 'Total so far',
  paid: 'Paid',
  beingRefunded: 'Being refunded',
  refunded: 'Refunded',
  toPay: 'To pay',

  // My pickups and tracking
  listFailed: 'We could not load your pickups. Check your internet connection and try again.',
  listEmpty: 'You have not booked a sample pickup yet.',
  older: 'Show older pickups',
  status: PICKUP_STATUS_META as StatusText,
  cashStatus: {
    paid: { label: 'Booking confirmed', message: 'We are booking the courier now.' },
    pickup_failed: { label: 'Pickup missed', message: 'The courier could not collect your samples. Our team has been told. You can still cancel.' }
  } as CashStatusText,
  cancelledRefunding: (total: number) => `This pickup was cancelled. Your full payment of ${money(total)} is being refunded.`,
  addressOnHold: {
    label: 'Order pending',
    message: 'Your order is placed. Our team is checking the address and will then book the courier. You do not need to do anything.'
  },
  cancelledUnpaid: 'This pickup was cancelled. No payment was taken.',
  cancelledRefunded: (total: number) => `This pickup was cancelled and your full payment of ${money(total)} was returned.`,
  packTitle: 'Get the samples ready',
  packName: 'Write the name shown on your slip on each packet, for example:',
  packBox: 'Pack everything in one box and keep it ready for the courier.',
  progress: 'Progress',
  waybill: 'Courier tracking number',
  cancel: 'Cancel pickup',
  cancelTitle: 'Cancel this pickup?',
  cancelPaid: (total: number) => `The courier will not come, and your full payment of ${money(total)} will be refunded.`,
  cancelUnpaid: 'The booking will be closed. No payment was taken.',
  keep: 'Keep it',

  // Test payment
  testPayTitle: 'Test payment',
  testPayMessage: (total: number, order: string) => `This is a test. No money is taken. Mark ${money(total)} for ${order} as paid?`,
  testPayYes: 'Mark as paid',
  testPayNo: 'Not now',

  // Problems. Codes come from the API; one that is not listed shows the server's own English
  // message in English and `somethingWrong` in Gujarati.
  offline: 'You seem to be offline. Check your internet connection and try again.',
  somethingWrong: 'Something went wrong. Please try again.',
  showServerMessage: true,
  errors: {
    PAYMENT_UNSUPPORTED: 'This payment method is not supported in this version of the app. Please update and try again.',
    PAYMENT_UNAVAILABLE: 'Payment could not start. Please try again.',
    PAYMENT_CHECK_FAILED: 'We could not confirm the payment yet. If money was taken, it will show here shortly. Do not pay again.'
  } as Record<string, string>
};

export type PickupText = typeof EN;

const guDigits = (value: string | number): string => String(value).replace(/[0-9]/g, (d) => '૦૧૨૩૪૫૬૭૮૯'[Number(d)]);
const guMoney = (amount: number | null | undefined): string => guDigits(money(amount));
const guTypeName = (item: PickupItem): string => item.typeLabelGu || item.typeLabel || item.sampleType;
const guState = (name: string): string => (name === 'Gujarat' ? 'ગુજરાત' : name);

const GU: PickupText = {
  ...dateFormats('gu-IN-u-nu-gujr'),

  digits: guDigits,
  money: guMoney,

  brand: 'શિવ એગ્રી સેમ્પલ પિકઅપ',
  testDelivery: 'ટેસ્ટ ડિલિવરી: કુરિયર આવશે નહીં અને ડિલિવરી ચાર્જ સાચો નથી.',
  testPayment: 'ટેસ્ટ ચૂકવણી: પૈસા કપાશે નહીં.',
  loading: 'લોડ થઈ રહ્યું છે…',
  tryAgain: 'ફરી પ્રયાસ કરો',
  back: 'પાછળ',
  continue: 'આગળ વધો',
  pleaseWait: 'રાહ જુઓ…',
  myPickups: 'મારા પિકઅપ',
  bookPickup: 'પિકઅપ બુક કરો',
  pay: (amount) => `${guMoney(amount)} ચૂકવો`,
  itemLabel: (item) => item.labelGu || item.label,
  typeName: guTypeName,
  items: (items) => items.filter((i) => i.quantity > 0).map((i) => `${guDigits(i.quantity)} ${guTypeName(i)}`).join(' અને '),
  address: (address) => formatPickupAddress({
    ...address, pincode: guDigits(address.pincode), state: guState(address.state || 'Gujarat')
  }),
  state: guState,

  loadFailed: 'બુકિંગ પેજ લોડ થઈ શક્યું નથી. ઇન્ટરનેટ કનેક્શન તપાસીને ફરી પ્રયાસ કરો.',
  closed: 'ઘરેથી સેમ્પલ પિકઅપ હાલમાં ચાલુ નથી. તમે સેમ્પલ અમારી લેબ પર લાવી શકો છો.',
  labAddress: 'લેબનું સરનામું જુઓ',
  step: (current, total) => `પગલું ${guDigits(current)} / ${guDigits(total)}`,
  samplesTitle: 'કયા સેમ્પલ લેવાના છે?',
  samplesLead: 'કુરિયર તમારા ઘરેથી સેમ્પલ લઈને અમારી લેબ સુધી પહોંચાડશે.',
  perSample: 'પ્રતિ સેમ્પલ, જીએસટી સાથે',
  sampleGroup: (name) => `${name}ના સેમ્પલ`,
  removeOne: (name) => `${name}નું એક સેમ્પલ ઘટાડો`,
  addOne: (name) => `${name}નું એક સેમ્પલ ઉમેરો`,
  checkMyPin: 'મારો પિન કોડ તપાસો',
  noSamples: 'આગળ વધવા માટે માટી અથવા પાણીનું ઓછામાં ઓછું એક સેમ્પલ ઉમેરો.',
  areaTitle: 'સેમ્પલ ક્યાંથી લેવાના છે?',
  areaLead: 'તમારા વિસ્તારમાં કુરિયર આવે છે કે નહીં અને તેનો ચાર્જ કેટલો છે તે અમે તપાસીશું. પિકઅપ આખા ગુજરાતમાં ઉપલબ્ધ છે.',
  pin: 'પિન કોડ',
  checking: 'તપાસી રહ્યા છીએ…',
  checkPin: 'પિન કોડ તપાસો',
  badPin: 'પિકઅપના સરનામાનો ૬ અંકનો પિન કોડ લખો.',
  available: 'પિકઅપ ઉપલબ્ધ છે.',
  deliveryCost: 'લેબ સુધીનો ડિલિવરી ચાર્જ:',
  phoneTitle: 'તમારો મોબાઇલ નંબર કન્ફર્મ કરો',
  phoneLead: 'કુરિયર આ નંબર પર ફોન કરશે અને દરેક અપડેટ વોટ્સએપ પર આ જ નંબર પર મળશે.',
  phone: 'મોબાઇલ નંબર',
  otp: 'વોટ્સએપ પર આવેલો કોડ',
  sendCode: 'વોટ્સએપ પર કોડ મોકલો',
  verify: 'કન્ફર્મ કરીને આગળ વધો',
  sendAgain: 'ફરી મોકલો',
  sendAgainIn: (seconds) => `${guDigits(seconds)} સેકન્ડ પછી ફરી મોકલો`,
  badPhone: '૧૦ અંકનો મોબાઇલ નંબર લખો.',
  badOtp: (length) => `વોટ્સએપ પર મોકલેલો ${guDigits(length)} અંકનો કોડ લખો.`,
  addressTitle: 'પિકઅપનું સરનામું',
  addressLead: 'કુરિયરને સહેલાઈથી મળે તેવી નજીકની જાણીતી જગ્યા લખો.',
  savedAddress: 'સાચવેલું સરનામું વાપરો',
  name: 'પૂરું નામ',
  line: 'ઘર, શેરી અને ગામ',
  landmark: 'નજીકની જાણીતી જગ્યા (વૈકલ્પિક)',
  city: 'શહેર અથવા તાલુકો',
  review: 'બુકિંગ તપાસો',
  badAddress: 'કુરિયર તમારા સુધી પહોંચી શકે તે માટે નામ, સરનામું અને શહેર લખો.',
  reviewTitle: 'વિગતો તપાસીને ચૂકવણી કરો',
  reviewSamples: 'સેમ્પલ',
  reviewFrom: 'ક્યાંથી લેવાના',
  reviewPhone: 'મોબાઇલ',
  refundRule: 'કુરિયર સેમ્પલ લઈ જાય તે પહેલાં રદ કરશો તો પૂરા પૈસા પાછા મળશે. ત્યાર પછી પૈસા પાછા મળશે નહીં.',
  cashTitle: 'વિગતો તપાસીને બુક કરો',
  cashNote: (total) => `કેશ ઓન ડિલિવરીમાં હમણાં કંઈ ચૂકવવાનું નથી. ${guMoney(total)} પછીથી રોકડા ચૂકવવાના રહેશે.`,
  cashCancelRule: 'કુરિયર સેમ્પલ લઈ જાય તે પહેલાં તમે બુકિંગ રદ કરી શકો છો.',
  bookCash: 'કેશ ઓન ડિલિવરીથી બુક કરો',
  notPaid: 'ચૂકવણી પૂરી થઈ નથી, એટલે પિકઅપ હજી બુક થયું નથી. તમે તૈયાર હો ત્યારે ફરી ચૂકવણી કરી શકો છો.',
  paymentFailed: 'ચૂકવણી થઈ શકી નથી. ફરી પ્રયાસ કરો.',

  slip: 'સેમ્પલ સ્લિપ',
  slipLabel: 'તમારી સેમ્પલ સ્લિપ',
  draft: 'ડ્રાફ્ટ',
  packets: 'પેકેટ',
  slipEmpty: 'માટી અથવા પાણીનું સેમ્પલ ઉમેરશો એટલે અહીં દેખાશે.',
  delivery: 'પિકઅપ અને ડિલિવરી',
  pinNeeded: 'પિન કોડ જરૂરી',
  total: 'કુલ',
  totalSoFar: 'અત્યાર સુધીનું કુલ',
  paid: 'ચૂકવેલ',
  beingRefunded: 'પાછા મળી રહ્યા છે',
  refunded: 'પાછા આપ્યા',
  toPay: 'ચૂકવવાના',

  listFailed: 'તમારા પિકઅપ લોડ થઈ શક્યા નથી. ઇન્ટરનેટ કનેક્શન તપાસીને ફરી પ્રયાસ કરો.',
  listEmpty: 'તમે હજી સુધી કોઈ સેમ્પલ પિકઅપ બુક કર્યું નથી.',
  older: 'જૂના પિકઅપ બતાવો',
  status: {
    awaiting_payment: { label: 'ચૂકવણી બાકી', message: 'કુરિયર બુક કરવા માટે ચૂકવણી કરો. ચૂકવણી વગરનું બુકિંગ આપોઆપ બંધ થઈ જશે.' },
    payment_failed: { label: 'ચૂકવણી નિષ્ફળ', message: 'ચૂકવણી થઈ શકી નથી. તમે ફરી પ્રયાસ કરી શકો છો.' },
    paid: { label: 'ચૂકવણી મળી', message: 'અમે હમણાં કુરિયર બુક કરી રહ્યા છીએ.' },
    pickup_booked: { label: 'પિકઅપ બુક થયું', message: 'કુરિયર નીકળશે ત્યારે અમે તમને વોટ્સએપ પર જાણ કરીશું.' },
    courier_on_the_way: { label: 'કુરિયર રસ્તામાં છે', message: 'પેક કરેલા સેમ્પલ અને ફોન તમારી પાસે રાખો.' },
    picked_up: { label: 'સેમ્પલ લેવાઈ ગયા', message: 'તમારા સેમ્પલ કુરિયર પાસે છે.' },
    in_transit: { label: 'લેબ તરફ રવાના', message: 'તમારા સેમ્પલ અમારી લેબ તરફ આવી રહ્યા છે.' },
    received: { label: 'લેબમાં પહોંચ્યા', message: 'તમારા સેમ્પલ લેબમાં પહોંચી ગયા છે.' },
    testing: { label: 'ચકાસણી ચાલુ છે', message: 'તમારા સેમ્પલની ચકાસણી થઈ રહી છે.' },
    report_ready: { label: 'રિપોર્ટ તૈયાર', message: 'ચકાસણી પૂરી થઈ ગઈ છે અને તમારો રિપોર્ટ તૈયાર છે.' },
    pickup_failed: { label: 'પિકઅપ થયું નહીં', message: 'કુરિયર તમારા સેમ્પલ લઈ શક્યું નથી. અમારી ટીમને જાણ કરી છે. તમે હજી પણ રદ કરીને પૂરા પૈસા પાછા મેળવી શકો છો.' },
    cancelled: { label: 'રદ થયું', message: 'આ પિકઅપ રદ થયું છે.' },
    refunded: { label: 'પૈસા પાછા આપ્યા', message: 'આ પિકઅપ રદ થયું છે અને તમારા પૈસા પાછા આપી દીધા છે.' },
    lost: { label: 'સેમ્પલ ખોવાયા', message: 'કુરિયરે જણાવ્યું છે કે આ સેમ્પલ ખોવાઈ ગયા છે. અમારી ટીમને જાણ કરી છે.' }
  },
  cashStatus: {
    paid: { label: 'બુકિંગ કન્ફર્મ થયું', message: 'અમે હમણાં કુરિયર બુક કરી રહ્યા છીએ.' },
    pickup_failed: { label: 'પિકઅપ થયું નહીં', message: 'કુરિયર તમારા સેમ્પલ લઈ શક્યું નથી. અમારી ટીમને જાણ કરી છે. તમે હજી પણ રદ કરી શકો છો.' }
  },
  cancelledRefunding: (total) => `આ પિકઅપ રદ થયું છે. તમારા પૂરા ${guMoney(total)} પાછા મોકલી રહ્યા છીએ.`,
  addressOnHold: {
    label: 'ઓર્ડર બાકી છે',
    message: 'તમારો ઓર્ડર મળી ગયો છે. અમારી ટીમ સરનામું તપાસીને કુરિયર બુક કરશે. તમારે કંઈ કરવાની જરૂર નથી.'
  },
  cancelledUnpaid: 'આ પિકઅપ રદ થયું છે. કોઈ ચૂકવણી લેવાઈ નથી.',
  cancelledRefunded: (total) => `આ પિકઅપ રદ થયું છે અને તમારા પૂરા ${guMoney(total)} પાછા આપી દીધા છે.`,
  packTitle: 'સેમ્પલ તૈયાર કરો',
  packName: 'સ્લિપ પર દેખાતું નામ દરેક પેકેટ પર લખો, જેમ કે:',
  packBox: 'બધું એક બોક્સમાં પેક કરીને કુરિયર માટે તૈયાર રાખો.',
  progress: 'પ્રગતિ',
  waybill: 'કુરિયર ટ્રેકિંગ નંબર',
  cancel: 'પિકઅપ રદ કરો',
  cancelTitle: 'આ પિકઅપ રદ કરવું છે?',
  cancelPaid: (total) => `કુરિયર આવશે નહીં અને તમારા પૂરા ${guMoney(total)} પાછા મળશે.`,
  cancelUnpaid: 'બુકિંગ બંધ થઈ જશે. કોઈ ચૂકવણી લેવાઈ નથી.',
  keep: 'ચાલુ રાખો',

  testPayTitle: 'ટેસ્ટ ચૂકવણી',
  testPayMessage: (total, order) => `આ ફક્ત ટેસ્ટ છે. પૈસા કપાશે નહીં. ${order} માટે ${guMoney(total)} ચૂકવાયેલા ગણવા છે?`,
  testPayYes: 'ચૂકવાયેલ ગણો',
  testPayNo: 'હમણાં નહીં',

  offline: 'ઇન્ટરનેટ બંધ હોય તેવું લાગે છે. કનેક્શન તપાસીને ફરી પ્રયાસ કરો.',
  somethingWrong: 'કંઈક ખોટું થયું. ફરી પ્રયાસ કરો.',
  showServerMessage: false,
  errors: {
    PAYMENT_UNSUPPORTED: 'એપના આ વર્ઝનમાં આ રીતે ચૂકવણી થઈ શકતી નથી. એપ અપડેટ કરીને ફરી પ્રયાસ કરો.',
    PICKUP_UNAVAILABLE: 'ઘરેથી સેમ્પલ પિકઅપ હાલમાં ચાલુ નથી.',
    INVALID_ITEMS: 'સેમ્પલની સંખ્યા તપાસીને ફરી પ્રયાસ કરો.',
    INVALID_PINCODE: 'પિકઅપના સરનામાનો ૬ અંકનો પિન કોડ લખો.',
    OUTSIDE_SERVICE_AREA: 'હાલમાં અમે ફક્ત ગુજરાતમાંથી સેમ્પલ લઈએ છીએ. ગુજરાતનો પિન કોડ લખો.',
    NOT_SERVICEABLE: 'આ પિન કોડ પર હજી કુરિયર પિકઅપ મળતું નથી. નજીકનો બીજો પિન કોડ અજમાવો.',
    RATE_UNAVAILABLE: 'કુરિયર પાસેથી ડિલિવરી ચાર્જ મળી શક્યો નથી. થોડી મિનિટ પછી ફરી પ્રયાસ કરો.',
    PHONE_NOT_VERIFIED: 'પિકઅપ બુક કરતાં પહેલાં તમારો મોબાઇલ નંબર કન્ફર્મ કરો.',
    INVALID_ADDRESS: 'કુરિયર તમારા સુધી પહોંચી શકે તે માટે નામ, સરનામું અને શહેર લખો.',
    INVALID_REQUEST_ID: 'પેજ ફરી લોડ કરીને પ્રયાસ કરો.',
    PRICE_CHANGED: 'ચાર્જ બદલાયો છે. નવી કુલ રકમ તપાસો.',
    PAYMENT_METHOD_CHANGED: 'ચૂકવણીની રીત બદલાઈ છે. પેજ ફરી લોડ કરીને પ્રયાસ કરો.',
    PAYMENT_UNAVAILABLE: 'ચૂકવણી શરૂ થઈ શકી નથી. ફરી પ્રયાસ કરો.',
    PAYMENT_CHECK_FAILED: 'ચૂકવણી હજી કન્ફર્મ થઈ શકી નથી. પૈસા કપાયા હશે તો થોડી વારમાં અહીં દેખાશે. ફરી ચૂકવણી કરશો નહીં.',
    AMOUNT_MISMATCH: 'આ ચૂકવણી અમારી ટીમે જાતે તપાસવી પડશે. તેમને જાણ કરી દીધી છે.',
    NOT_PAYABLE: 'આ પિકઅપ માટે હવે ચૂકવણી થઈ શકશે નહીં.',
    NOT_CANCELLABLE: 'કુરિયર સેમ્પલ લઈ ગયું હોવાથી આ પિકઅપ હવે રદ થઈ શકશે નહીં.',
    COURIER_REFUSED_CANCEL: 'કુરિયર પિકઅપ રદ થઈ શક્યું નથી, એટલે તે હજી બુક છે. કુરિયર આવે તો સેમ્પલ આપશો નહીં અને થોડી મિનિટ પછી ફરી રદ કરો.',
    ORDER_BUSY: 'આ ઓર્ડર અપડેટ થઈ રહ્યો છે. થોડી વાર પછી ફરી પ્રયાસ કરો.',
    NOT_FOUND: 'આ પિકઅપ મળ્યું નથી.',
    TOO_MANY_REQUESTS: 'ઘણા બધા પ્રયાસ થયા છે. થોડી વાર પછી ફરી પ્રયાસ કરો.',
    PHONE_TAKEN: 'આ મોબાઇલ નંબર બીજા ખાતા સાથે જોડાયેલો છે.',
    OTP_NOT_SENT: 'કોડ મોકલી શકાયો નથી. થોડી વાર પછી ફરી પ્રયાસ કરો.',
    OTP_COOLDOWN: 'બીજો કોડ મંગાવતાં પહેલાં થોડી રાહ જુઓ.',
    OTP_HOURLY_LIMIT: 'આ નંબર પર ઘણા કોડ મંગાવ્યા છે. થોડા સમય પછી ફરી પ્રયાસ કરો.',
    OTP_NOT_FOUND: 'આ નંબર માટે કોઈ ચાલુ કોડ નથી. નવો કોડ મંગાવો.',
    OTP_EXPIRED: 'કોડનો સમય પૂરો થઈ ગયો છે. નવો કોડ મંગાવો.',
    OTP_TOO_MANY_ATTEMPTS: 'ઘણી વાર ખોટો કોડ લખાયો છે. નવો કોડ મંગાવો.',
    OTP_MISMATCH: 'કોડ ખોટો છે. ફરી તપાસીને લખો.',
    OTP_NOT_REGISTERED: 'આ મોબાઇલ નંબર નોંધાયેલો નથી. શિવ એગ્રી કન્સલ્ટન્સીનો સંપર્ક કરો.'
  }
};

/**
 * Label and message for a stage of this order, in the wording for how it is paid. Without a
 * stage it describes the order as it stands now, including a wait for staff to fix the address.
 */
export function pickupStatusText(t: PickupText, order: PickupOrder, stage?: PickupStatus): { label: string; message: string } {
  const status = stage ?? order.status;
  if (!stage && order.addressOnHold && status === 'paid') return t.addressOnHold;
  const cash = order.paymentMethod === 'cod' && (status === 'paid' || status === 'pickup_failed');
  return cash ? t.cashStatus[status] : t.status[status];
}

export const PICKUP_TEXT = { gu: GU, en: EN };
export type PickupLanguage = keyof typeof PICKUP_TEXT;
