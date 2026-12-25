/**
 * Signs in to Zoho Payments once and saves ZOHO_PAYMENTS_REFRESH_TOKEN in backend/src/.env.
 * Moves no money. Fill in the account ID, client ID and client secret first, and register
 * http://localhost:3999/zoho as a redirect URI of the client.
 * Usage, from backend/: node src/scripts/connect-zoho-payments.js
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const crypto = require('crypto');

const ENV_FILE = path.join(__dirname, '../.env');
require('dotenv').config({ path: ENV_FILE, quiet: true });
const config = require('../config/samplePickup');
const { ENVIRONMENTS, TOKEN_URL } = require('../services/samplePickup/payment/zohoPayment');

const PORT = 3999;
const REDIRECT_URI = `http://localhost:${PORT}/zoho`;
const SCOPES = ['payments.CREATE', 'payments.READ', 'refunds.CREATE', 'refunds.READ'];

const environment = ENVIRONMENTS[config.paymentGateway];
const { accountId, clientId, clientSecret } = config.zoho;

function saveToken(value) {
  const line = `ZOHO_PAYMENTS_REFRESH_TOKEN=${value}`;
  const text = fs.readFileSync(ENV_FILE, 'utf8');
  const pattern = /^ZOHO_PAYMENTS_REFRESH_TOKEN=.*$/m;
  fs.writeFileSync(ENV_FILE, pattern.test(text) ? text.replace(pattern, () => line) : `${text.replace(/\n*$/, '\n')}${line}\n`);
}

async function exchange(code) {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code', code, client_id: clientId, client_secret: clientSecret, redirect_uri: REDIRECT_URI
    })
  });
  const body = await response.json().catch(() => ({}));
  if (!body.refresh_token) throw new Error(`Zoho gave no refresh token: ${body.error || `HTTP ${response.status}`}`);
  return body.refresh_token;
}

function main() {
  const missing = Object.entries({
    ZOHO_PAYMENTS_ACCOUNT_ID: accountId, ZOHO_PAYMENTS_CLIENT_ID: clientId, ZOHO_PAYMENTS_CLIENT_SECRET: clientSecret
  }).filter(([, value]) => !value).map(([key]) => key);
  if (!environment) missing.unshift('SAMPLE_PICKUP_PAYMENT_GATEWAY (ZOHO or ZOHO_SANDBOX)');
  if (missing.length) {
    console.error(`Set these in backend/src/.env first: ${missing.join(', ')}`);
    process.exitCode = 1;
    return;
  }

  const state = crypto.randomUUID();
  const link = `https://accounts.zoho.in/oauth/v2/org/auth?${new URLSearchParams({
    scope: SCOPES.map((scope) => `${environment.scopePrefix}.${scope}`).join(','),
    client_id: clientId,
    soid: `${environment.soidPrefix}.${accountId}`,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    access_type: 'offline',
    prompt: 'consent',
    state
  })}`;

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, REDIRECT_URI);
    if (url.pathname !== '/zoho') return res.writeHead(404).end();
    if (url.searchParams.get('state') !== state) return res.writeHead(400).end('Open the link from the terminal again.');
    let message;
    try {
      const code = url.searchParams.get('code');
      if (!code) throw new Error(`Zoho refused access: ${url.searchParams.get('error') || 'no code'}`);
      saveToken(await exchange(code));
      message = 'Zoho Payments is connected. Restart the backend.';
      console.log(message);
    } catch (err) {
      message = err.message;
      console.error(message);
      process.exitCode = 1;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain', Connection: 'close' }).end(message);
    server.close();
  });
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Gateway: ${config.paymentGateway.toUpperCase()}\nOpen this link, signed in as the Zoho Payments owner or an admin:\n\n${link}\n`);
  });
}

main();
