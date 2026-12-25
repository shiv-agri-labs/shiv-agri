/**
 * Makes one real Sarvam call and prints the English address. Books nothing.
 * Usage, from backend/: node src/scripts/check-sarvam-address.js ["address in Gujarati"]
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env'), quiet: true });
const { convertAddress } = require('../services/samplePickup/addressConverter');

convertAddress({
  name: 'રમેશભાઈ પટેલ',
  line: process.argv[2] || 'ઘર નં. ૧૨, રામજી મંદિરની પાછળ, સ્ટેશન રોડ',
  landmark: 'પ્રાથમિક શાળાની સામે',
  city: 'જૂનાગઢ'
}).then(
  (english) => console.log(english),
  (err) => { console.error(err.message); process.exitCode = 1; }
);
