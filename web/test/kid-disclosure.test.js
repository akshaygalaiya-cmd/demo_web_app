// LWM-ORD-4031 · CTL-WM-207 pre-trade KID disclosure handled by the web orders client (P1–P4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeOrder } from '../src/orders.js';
import { reportFailure } from '../src/reporter.js';
import { createApp } from '../../backend/app.js';

const ORDER = { accountId: 'BIA-20417', isin: 'GB00LW000207', amountPence: 2500000 };
const DISCLOSURE = { isin: 'GB00LW000207', fundName: 'LW Sustainable Global Equity Fund', kidVersion: '2026-11', documentTitle: 'Key Information Document · LW Sustainable Global Equity Fund B Acc', riskIndicator: 5, costsSummary: 'Ongoing charges 0.32% a year · no dealing charge', token: 'kid_issued_for_207' };
const REPORTS_ON = { enabled: true, baseUrl: 'https://alerts.example.test' };

function recorder(...responses) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    const [status, body] = responses[Math.min(calls.length - 1, responses.length - 1)];
    return { status, json: async () => body };
  };
  return { calls, fetchImpl };
}

async function withApi(options, run) {
  const server = createApp({ serveWeb: false, ...options }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    return await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.close();
  }
}

const kidRequired = (disclosure = DISCLOSURE) => [403, { success: false, code: 'KID_ACKNOWLEDGEMENT_REQUIRED', requestId: 'req-kid', disclosure }];

test('P1 · 403 KID_ACKNOWLEDGEMENT_REQUIRED is a disclosure step, not a platform failure, and is never reported', async () => {
  const { fetchImpl } = recorder(kidRequired());
  const error = await placeOrder(ORDER, { fetchImpl }).catch((failure) => failure);
  assert.equal(error.kind, 'disclosure');
  assert.equal(error.isPlatformFailure, false);
  assert.equal(error.backendCode, 'KID_ACKNOWLEDGEMENT_REQUIRED');
  assert.equal(error.disclosure.token, 'kid_issued_for_207');
  assert.equal(error.disclosure.kidVersion, '2026-11');
  const report = await reportFailure(error, ORDER, { config: REPORTS_ON, fetchImpl: () => assert.fail('report sent') });
  assert.equal(report.outcome, 'ignored');
});

test('P1 · confirm resubmits the identical order plus kidAcknowledgement { kidVersion, disclosureToken }', async () => {
  const { calls, fetchImpl } = recorder(kidRequired(), [201, { success: true, order: { orderId: 'ORD-77120' } }]);
  const first = await placeOrder(ORDER, { fetchImpl }).catch((error) => error);
  const order = await placeOrder(ORDER, { fetchImpl, disclosure: first.disclosure });
  assert.equal(order.orderId, 'ORD-77120');
  const { kidAcknowledgement, ...resubmitted } = calls[1].body;
  assert.deepEqual(resubmitted, calls[0].body);
  assert.deepEqual(kidAcknowledgement, { kidVersion: '2026-11', disclosureToken: 'kid_issued_for_207' });
  assert.equal('kidAcknowledgement' in calls[0].body, false);
});

test('P1 · against the shared orders API: 403 → 201 Order placed', () => withApi({}, async (base) => {
  const first = await placeOrder(ORDER, { baseUrl: base }).catch((error) => error);
  assert.equal(first.status, 403);
  assert.equal(first.kind, 'disclosure');
  const order = await placeOrder(ORDER, { baseUrl: base, disclosure: first.disclosure });
  assert.match(order.orderId, /^ORD-\d+$/);
  assert.equal(order.amountPence, ORDER.amountPence);
}));

test('P2 · reaching the KID step places nothing until the client confirms', () => withApi({}, async (base) => {
  const error = await placeOrder(ORDER, { baseUrl: base }).catch((failure) => failure);
  assert.equal(error.kind, 'disclosure');
  const { orders } = await (await fetch(`${base}/api/wealth/orders`)).json();
  assert.deepEqual(orders, []);
}));

test('P3 · a disclosure token is only ever sent for the order it was issued for', async () => {
  const { fetchImpl } = recorder(kidRequired());
  const issued = (await placeOrder(ORDER, { fetchImpl }).catch((error) => error)).disclosure;
  const others = [
    { ...ORDER, isin: 'GB00LW000315' },
    { ...ORDER, amountPence: 1000000 },
    { ...ORDER, accountId: 'BIA-99999' },
  ];
  for (const other of others) {
    const network = recorder([201, { success: true, order: {} }]);
    await assert.rejects(placeOrder(other, { fetchImpl: network.fetchImpl, disclosure: issued }), (error) => error.kind === 'invalid' && !error.isPlatformFailure);
    assert.equal(network.calls.length, 0, `token sent for ${JSON.stringify(other)}`);
  }
});

test('P3 · a disclosure that did not come from an order response is never sent', async () => {
  const network = recorder([201, { success: true, order: {} }]);
  await assert.rejects(placeOrder(ORDER, { fetchImpl: network.fetchImpl, disclosure: { ...DISCLOSURE } }), (error) => error.kind === 'invalid');
  assert.equal(network.calls.length, 0);
});

test('P4 · 403 DISCLOSURE_TOKEN_INVALID returns the fresh disclosure inline and is never reported', async () => {
  const fresh = { ...DISCLOSURE, token: 'kid_fresh' };
  const { calls, fetchImpl } = recorder(kidRequired(), [403, { success: false, code: 'DISCLOSURE_TOKEN_INVALID', reason: 'expired', requestId: 'req-2', disclosure: fresh }], [201, { success: true, order: { orderId: 'ORD-77121' } }]);
  const first = await placeOrder(ORDER, { fetchImpl }).catch((error) => error);
  const second = await placeOrder(ORDER, { fetchImpl, disclosure: first.disclosure }).catch((error) => error);
  assert.equal(second.kind, 'disclosure');
  assert.equal(second.backendCode, 'DISCLOSURE_TOKEN_INVALID');
  assert.equal(second.isPlatformFailure, false);
  assert.equal(second.disclosure.token, 'kid_fresh');
  assert.equal((await reportFailure(second, ORDER, { config: REPORTS_ON, fetchImpl: () => assert.fail('report sent') })).outcome, 'ignored');
  const order = await placeOrder(ORDER, { fetchImpl, disclosure: second.disclosure });
  assert.equal(order.orderId, 'ORD-77121');
  assert.equal(calls[2].body.kidAcknowledgement.disclosureToken, 'kid_fresh');
});

test('P4 · against the shared orders API with an expired token: 403 → 403 DISCLOSURE_TOKEN_INVALID with a fresh disclosure', () => withApi({ disclosureTtlSeconds: 0.001 }, async (base) => {
  const first = await placeOrder(ORDER, { baseUrl: base }).catch((error) => error);
  await new Promise((resolve) => setTimeout(resolve, 20));
  const expired = await placeOrder(ORDER, { baseUrl: base, disclosure: first.disclosure }).catch((error) => error);
  assert.equal(expired.status, 403);
  assert.equal(expired.backendCode, 'DISCLOSURE_TOKEN_INVALID');
  assert.equal(expired.kind, 'disclosure');
  assert.notEqual(expired.disclosure.token, first.disclosure.token);
}));

test('a 403 without a disclosure is still an unexpected platform failure', async () => {
  const { fetchImpl } = recorder([403, { success: false, code: 'KID_ACKNOWLEDGEMENT_REQUIRED', requestId: 'req-x' }]);
  await assert.rejects(placeOrder(ORDER, { fetchImpl }), (error) => error.kind === 'rejected' && error.isPlatformFailure);
});
