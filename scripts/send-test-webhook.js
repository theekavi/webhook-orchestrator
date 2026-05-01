// Test webhook script for Windows PowerShell
// Run: node scripts/send-test-webhook.js

const crypto = require('crypto');
const http = require('http');

const SECRET = process.env.WEBHOOK_SECRET_SHOPIFY || 'change_me_to_random_long_string';
const ORDER_ID = process.argv[2] || `order_${Date.now()}`;
const URL = process.env.URL || 'http://localhost:3000/webhooks/shopify';
const TIMESTAMP = Math.floor(Date.now() / 1000);

const body = JSON.stringify({
  id: ORDER_ID,
  event: 'order.created',
  amount: 1500,
  currency: 'USD',
  customer: { email: 'test@example.com' },
});

const signedPayload = `${TIMESTAMP}.${body}`;
const signature = crypto.createHmac('sha256', SECRET).update(signedPayload).digest('hex');

const url = new URL(URL);
const options = {
  hostname: url.hostname,
  port: url.port,
  path: url.pathname,
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-Webhook-Signature': signature,
    'X-Webhook-Timestamp': String(TIMESTAMP),
    'Content-Length': Buffer.byteLength(body),
  },
};

console.log(`→ POST ${URL}`);
console.log(`→ Order ID: ${ORDER_ID}`);
console.log();

const req = http.request(options, (res) => {
  let data = '';
  res.on('data', (chunk) => (data += chunk));
  res.on('end', () => {
    console.log(`Status: ${res.statusCode}`);
    try {
      console.log(JSON.stringify(JSON.parse(data), null, 2));
    } catch {
      console.log(data);
    }
  });
});

req.on('error', (err) => {
  console.error('Error:', err.message);
  process.exit(1);
});

req.write(body);
req.end();
