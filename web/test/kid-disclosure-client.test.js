// LWM-ORD-4031 remediation: the web client handles CTL-WM-207 (parity scenarios P1–P4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kidAcknowledgementFor, placeOrder } from '../src/orders.js';
import { reportFailure } from '../src/reporter.js';
import { startServer } from '../../backend/test/helpers.js';

const ORDER = { accountId: 'BIA-20417', isin: 'GB00LW000207', amountPence: 2500000 };
const DISCLOSURE = { isin: 'GB00LW000207', fundName: 'LW Sustainable Global Equity Fund', kidVersion: '2026-11', token: 'kid_aaaaaaaaaaaaaaaaaaaaaaaa', riskIndicator: 5 };
const scripted = (responses) => {
  const requests = [];
  const fetchImpl = async (url, init) => {
    requests.push(JSON.parse(init.body));
    const [status, body] = responses.shift();
    return { status, json: async () => body };
  };
  return { requests, fetchImpl };
};
const disclosureError = (fetchImpl, options = {}) => placeOrder(ORDER, { fetchImpl, ...options }).then(() => assert.fail('expected a disclosure step'), (error) => error);
const REPORTS_ON = { enabled: true, baseUrl: 'https://alerts.example.test' };

test('P1 · 403 KID_ACKNOWLEDGEMENT_REQUIRED is a disclosure step, then the identical order is resubmitted with the acknowledgement', async () => {
  const { requests, fetchImpl } = scripted([
    [403, { success: false, code: 'KID_ACKNOWLEDGEMENT_REQUIRED', requestId: 'req-1', disclosure: DISCLOSURE }],
    [201, { success: true, order: { orderId: 'ORD-77120' } }],
  ]);
  const error = await disclosureError(fetchImpl);
  assert.equal(error.kind, 'disclosure');
  assert.equal(error.isPlatformFailure, false);
  assert.deepEqual(error.disclosure, DISCLOSURE);
  const report = await reportFailure(error, ORDER, { config: REPORTS_ON, fetchImpl: () => assert.fail('KID step must not be reported') });
  assert.equal(report.outcome, 'ignored');

  const placed = await placeOrder(ORDER, { fetchImpl, kidAcknowledgement: kidAcknowledgementFor(ORDER, { order: ORDER, disclosure: error.disclosure }) });
  assert.equal(placed.orderId, 'ORD-77120');
  assert.equal(requests[0].kidAcknowledgement, undefined);
  const { kidAcknowledgement, ...resubmitted } = requests[1];
  assert.deepEqual(resubmitted, requests[0]);
  assert.deepEqual(kidAcknowledgement, { kidVersion: '2026-11', disclosureToken: DISCLOSURE.token });
});

test('P1 · against the shared orders API: 403 → 201 Order placed', async () => {
  const api = await startServer();
  try {
    const error = await disclosureError(fetch, { baseUrl: api.base });
    assert.equal(error.backendCode, 'KID_ACKNOWLEDGEMENT_REQUIRED');
    const placed = await placeOrder(ORDER, { baseUrl: api.base, kidAcknowledgement: kidAcknowledgementFor(ORDER, { order: ORDER, disclosure: error.disclosure }) });
    assert.match(placed.orderId, /^ORD-\d+$/);
    assert.equal(placed.status, 'Accepted');
  } finally {
    await api.close();
  }
});

test('P2 · cancelling at the KID step places nothing and raises no failure', async () => {
  const api = await startServer();
  try {
    const error = await disclosureError(fetch, { baseUrl: api.base });
    assert.equal(error.kind, 'disclosure');
    assert.equal(error.isPlatformFailure, false);
    assert.deepEqual((await api.call('GET', '/api/wealth/orders')).body.orders, []);
  } finally {
    await api.close();
  }
});

test('P3 · a disclosure token is only ever sent for the order it was issued for', async () => {
  const pending = { order: ORDER, disclosure: DISCLOSURE };
  assert.deepEqual(kidAcknowledgementFor(ORDER, pending), { kidVersion: '2026-11', disclosureToken: DISCLOSURE.token });
  assert.equal(kidAcknowledgementFor({ ...ORDER, isin: 'GB00LW000315' }, pending), null);
  assert.equal(kidAcknowledgementFor({ ...ORDER, amountPence: 1000000 }, pending), null);
  assert.equal(kidAcknowledgementFor({ ...ORDER, accountId: 'BIA-99999' }, pending), null);
  assert.equal(kidAcknowledgementFor(ORDER, { order: ORDER, disclosure: { ...DISCLOSURE, isin: 'GB00LW000315' } }), null);
  assert.equal(kidAcknowledgementFor(ORDER, null), null);

  const { requests, fetchImpl } = scripted([[403, { code: 'KID_ACKNOWLEDGEMENT_REQUIRED', requestId: 'req-3', disclosure: { ...DISCLOSURE, isin: 'GB00LW000315', token: 'kid_bbbbbbbbbbbbbbbbbbbbbbbb' } }]]);
  const other = { ...ORDER, isin: 'GB00LW000315' };
  await placeOrder(other, { fetchImpl, kidAcknowledgement: kidAcknowledgementFor(other, pending) }).catch(() => {});
  assert.equal(requests[0].kidAcknowledgement, undefined);
});

test('P4 · 403 DISCLOSURE_TOKEN_INVALID returns the fresh disclosure and is not a platform failure', async () => {
  const fresh = { ...DISCLOSURE, token: 'kid_cccccccccccccccccccccccc' };
  const { fetchImpl } = scripted([[403, { success: false, code: 'DISCLOSURE_TOKEN_INVALID', reason: 'expired', requestId: 'req-4', disclosure: fresh }]]);
  const error = await disclosureError(fetchImpl, { kidAcknowledgement: { kidVersion: '2026-11', disclosureToken: DISCLOSURE.token } });
  assert.equal(error.kind, 'disclosure');
  assert.equal(error.backendCode, 'DISCLOSURE_TOKEN_INVALID');
  assert.equal(error.disclosure.token, fresh.token);
  assert.equal((await reportFailure(error, ORDER, { config: REPORTS_ON, fetchImpl: () => assert.fail('reported') })).outcome, 'ignored');
});

test('P4 · against the shared orders API with a 1 s disclosure lifetime: 403 → 403 DISCLOSURE_TOKEN_INVALID with a fresh token', async () => {
  const api = await startServer({ disclosureTtlSeconds: 1 });
  try {
    const first = await disclosureError(fetch, { baseUrl: api.base });
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const expired = await disclosureError(fetch, { baseUrl: api.base, kidAcknowledgement: kidAcknowledgementFor(ORDER, { order: ORDER, disclosure: first.disclosure }) });
    assert.equal(expired.backendCode, 'DISCLOSURE_TOKEN_INVALID');
    assert.equal(expired.isPlatformFailure, false);
    assert.notEqual(expired.disclosure.token, first.disclosure.token);
  } finally {
    await api.close();
  }
});

test('a 403 without a disclosure is still an unexpected rejection (reported platform failure)', async () => {
  const { fetchImpl } = scripted([[403, { code: 'ACCOUNT_RESTRICTED', requestId: 'req-5' }]]);
  await assert.rejects(placeOrder(ORDER, { fetchImpl }), (error) => error.kind === 'rejected' && error.isPlatformFailure);
});
