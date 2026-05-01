// Minimal mock downstream — accepts any POST, occasionally fails to demonstrate retry
const http = require('http');

const port = parseInt(process.argv[2] || '4001', 10);
const name = process.argv[3] || 'mock';

// Probability of failure for demo purposes
const FAIL_RATE = parseFloat(process.env.FAIL_RATE || '0.0');

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    if (Math.random() < FAIL_RATE) {
      console.log(`[${name}] simulated failure for ${req.headers['x-event-id']}`);
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'simulated downstream failure' }));
      return;
    }

    console.log(`[${name}] received ${req.headers['x-event-id']}`);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, downstream: name }));
  });
});

server.listen(port, () => {
  console.log(`[${name}] listening on :${port} (fail_rate=${FAIL_RATE})`);
});
