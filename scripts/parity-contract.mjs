#!/usr/bin/env node
// Backend half of the parity matrix: drives the shared orders API for P1–P5 over HTTP and
// prints the expected status sequence each client must reproduce.
//   npm run parity:contract                       # in-process API
//   npm run parity:contract -- --base http://127.0.0.1:4010
import { createApp } from '../backend/app.js';

const baseArg = process.argv.indexOf('--base');
let base = baseArg > -1 ? process.argv[baseArg + 1] : '';
let server;
if (!base) {
  server = createApp({ serveWeb: false }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
}

const call = async (method, path, body) => {
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
};
const ORDER = { accountId: 'BIA-20417', isin: 'GB00LW000207', side: 'BUY', amountPence: 2500000, channel: 'parity-contract' };
const ack = (disclosure) => ({ kidAcknowledgement: { kidVersion: disclosure.kidVersion, disclosureToken: disclosure.token } });
const rows = [];
const row = (id, scenario, statuses, pass) => rows.push({ id, scenario, backend: statuses.join(' → '), result: pass ? 'PASS' : 'FAIL' });

const p1a = await call('POST', '/api/wealth/orders', ORDER);
const p1b = await call('POST', '/api/wealth/orders', { ...ORDER, ...ack(p1a.body.disclosure || {}) });
row('P1', 'Confirm → acknowledge KID → order placed', [`${p1a.status} ${p1a.body.code}`, `${p1b.status}`], p1a.status === 403 && p1a.body.code === 'KID_ACKNOWLEDGEMENT_REQUIRED' && p1b.status === 201);

const before = (await call('GET', '/api/wealth/orders')).body.orders.length;
const p2 = await call('POST', '/api/wealth/orders', ORDER);
const afterCount = (await call('GET', '/api/wealth/orders')).body.orders.length;
row('P2', 'Cancel at the KID step places nothing', [`${p2.status}`], p2.status === 403 && before === afterCount);

const p3a = await call('POST', '/api/wealth/orders', ORDER);
const p3b = await call('POST', '/api/wealth/orders', { ...ORDER, isin: 'GB00LW000315', ...ack(p3a.body.disclosure || {}) });
row('P3', 'GB00LW000207 token reused for GB00LW000315', [`${p3a.status}`, `${p3b.status} ${p3b.body.code}`], p3b.status === 403 && p3b.body.reason === 'order-mismatch');

const p4a = await call('POST', '/api/wealth/orders', ORDER);
const p4b = await call('POST', '/api/wealth/orders', { ...ORDER, kidAcknowledgement: { kidVersion: '2026-05', disclosureToken: p4a.body.disclosure?.token } });
row('P4', 'Invalid / expired disclosure stays inline', [`${p4a.status}`, `${p4b.status} ${p4b.body.code}`], p4b.status === 403 && p4b.body.code === 'DISCLOSURE_TOKEN_INVALID' && Boolean(p4b.body.disclosure?.token));

const p5 = await call('GET', '/api/wealth/portfolio');
row('P5', 'Home / portfolio control', [`${p5.status}`], p5.status === 200 && p5.body.totalWealthPence === 128451620);

server?.close();
console.table(rows);
console.log(JSON.stringify({ base, rows }));
process.exit(rows.every((entry) => entry.result === 'PASS') ? 0 : 1);
