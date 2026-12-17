import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { CHANNEL, placeOrder } from '../src/orders.js';
import { reportFailure } from '../src/reporter.js';
import { startServer } from '../../backend/test/helpers.js';

const ORDER = { accountId: 'BIA-20417', isin: 'GB00LW000207', amountPence: 2500000 };
const OTHER_FUND = { accountId: 'BIA-20417', isin: 'GB00LW000315', amountPence: 2500000 };
const REPORTING_ON = { enabled: true, baseUrl: 'https://alerts.example.test', identity: {} };

const disclosureError = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  return assert.fail('expected a disclosure refusal');
};

const recordingFetch = (responses) => {
  const requests = [];
  const fetchImpl = async (url, init) => {
    requests.push({ url, body: JSON.parse(init.body) });
    const [status, body] = responses.shift();
    return { status, json: async () => body };
  };
  return { requests, fetchImpl };
};

let api;
before(async () => { api = await startServer(); });
after(() => api.close());

test('P1 · 403 KID_ACKNOWLEDGEMENT_REQUIRED is a KID step, not a platform failure', async () => {
  const error = await disclosureError(placeOrder(ORDER, { baseUrl: api.base }));
  assert.equal(error.kind, 'disclosure');
  assert.equal(error.status, 403);
  assert.equal(error.backendCode, 'KID_ACKNOWLEDGEMENT_REQUIRED');
  assert.equal(error.isPlatformFailure, false);
  assert.equal(error.disclosure.isin, ORDER.isin);
  assert.equal(error.disclosure.kidVersion, '2026-11');
  assert.equal(error.disclosure.riskIndicator, 5);
  assert.match(error.disclosure.documentTitle, /^Key Information Document · LW Sustainable Global Equity Fund/);
  const report = await reportFailure(error, ORDER, { config: REPORTING_ON, fetchImpl: () => assert.fail('report sent') });
  assert.equal(report.outcome, 'ignored');
});

test('P1 · Confirm and invest resubmits the identical order with kidAcknowledgement and is accepted', async () => {
  const { disclosure } = await disclosureError(placeOrder(ORDER, { baseUrl: api.base }));
  const order = await placeOrder(ORDER, { baseUrl: api.base, disclosure });
  assert.match(order.orderId, /^ORD-/);
  assert.equal(order.status, 'Accepted');

  const { requests, fetchImpl } = recordingFetch([[403, { code: 'KID_ACKNOWLEDGEMENT_REQUIRED', requestId: 'r1', disclosure }], [201, { success: true, order }]]);
  const refusal = await disclosureError(placeOrder(ORDER, { fetchImpl }));
  await placeOrder(ORDER, { fetchImpl, disclosure: refusal.disclosure });
  const [first, second] = requests.map((request) => request.body);
  assert.deepEqual(first, { ...ORDER, side: 'BUY', channel: CHANNEL });
  assert.deepEqual(second, { ...first, kidAcknowledgement: { kidVersion: disclosure.kidVersion, disclosureToken: disclosure.token } });
});

test('P2 · cancelling at the KID step places nothing', async () => {
  const before = (await api.call('GET', '/api/wealth/orders')).body.orders.length;
  const error = await disclosureError(placeOrder(ORDER, { baseUrl: api.base }));
  assert.equal(error.kind, 'disclosure');
  const afterCount = (await api.call('GET', '/api/wealth/orders')).body.orders.length;
  assert.equal(afterCount, before);
});

test('P3 · a token issued for GB00LW000207 is never sent for GB00LW000315', async () => {
  const { disclosure } = await disclosureError(placeOrder(ORDER, { baseUrl: api.base }));
  await assert.rejects(placeOrder(OTHER_FUND, { baseUrl: api.base, disclosure, fetchImpl: () => assert.fail('token sent for another fund') }), /cannot acknowledge an order for GB00LW000315/);

  const otherRefusal = await disclosureError(placeOrder(OTHER_FUND, { baseUrl: api.base }));
  assert.equal(otherRefusal.disclosure.isin, OTHER_FUND.isin);
  assert.notEqual(otherRefusal.disclosure.token, disclosure.token);
  const placed = await placeOrder(OTHER_FUND, { baseUrl: api.base, disclosure: otherRefusal.disclosure });
  assert.equal(placed.isin, OTHER_FUND.isin);
});

test('P4 · an expired disclosure is refused inline with a fresh token and never reported', async () => {
  const shortLived = await startServer({ disclosureTtlSeconds: 0 });
  try {
    const { disclosure } = await disclosureError(placeOrder(ORDER, { baseUrl: shortLived.base }));
    await new Promise((resolve) => setTimeout(resolve, 5));
    const error = await disclosureError(placeOrder(ORDER, { baseUrl: shortLived.base, disclosure }));
    assert.equal(error.kind, 'disclosure');
    assert.equal(error.status, 403);
    assert.equal(error.backendCode, 'DISCLOSURE_TOKEN_INVALID');
    assert.equal(error.isPlatformFailure, false);
    assert.notEqual(error.disclosure.token, disclosure.token);
    const report = await reportFailure(error, ORDER, { config: REPORTING_ON, fetchImpl: () => assert.fail('report sent') });
    assert.equal(report.outcome, 'ignored');
  } finally {
    await shortLived.close();
  }
});

test('a 403 without a disclosure is still a reported platform failure', async () => {
  const { fetchImpl } = recordingFetch([[403, { code: 'KID_ACKNOWLEDGEMENT_REQUIRED', requestId: 'req-9' }]]);
  const error = await disclosureError(placeOrder(ORDER, { fetchImpl }));
  assert.equal(error.kind, 'rejected');
  assert.equal(error.isPlatformFailure, true);
});
