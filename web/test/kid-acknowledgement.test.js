// LWM-ORD-4031 remediation: client half of parity scenarios P1–P4 against the real orders API (CTL-WM-207).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeOrder, OrderError, KID_ACKNOWLEDGEMENT_REQUIRED, DISCLOSURE_TOKEN_INVALID } from '../src/orders.js';
import { reportFailure } from '../src/reporter.js';
import { startServer } from '../../backend/test/helpers.js';

const ORDER = { accountId: 'BIA-20417', isin: 'GB00LW000207', amountPence: 2500000 };
const OTHER_FUND = { accountId: 'BIA-20417', isin: 'GB00LW000315', amountPence: 2500000 };
const REPORTING_ON = { enabled: true, baseUrl: 'https://alerts.example.test', identity: {} };

function recordingFetch() {
  const sent = [];
  const fetchImpl = (url, init) => { sent.push(JSON.parse(init.body)); return fetch(url, init); };
  return { sent, fetchImpl };
}

async function disclosureFor(order, options) {
  try {
    await placeOrder(order, options);
  } catch (error) {
    return error;
  }
  return assert.fail('expected the KID step');
}

test('P1: 403 KID_ACKNOWLEDGEMENT_REQUIRED is the KID step, then the identical order with kidAcknowledgement is placed', async () => {
  const api = await startServer();
  try {
    const { sent, fetchImpl } = recordingFetch();
    const error = await disclosureFor(ORDER, { baseUrl: api.base, fetchImpl });
    assert.equal(error.kind, 'disclosure');
    assert.equal(error.status, 403);
    assert.equal(error.backendCode, KID_ACKNOWLEDGEMENT_REQUIRED);
    assert.equal(error.isPlatformFailure, false);
    assert.equal(error.disclosure.isin, ORDER.isin);
    assert.match(error.disclosure.documentTitle, /^Key Information Document · LW Sustainable Global Equity Fund/);
    assert.equal(error.disclosure.riskIndicator, 5);
    const report = await reportFailure(error, ORDER, { config: REPORTING_ON, fetchImpl: () => assert.fail('KID step must not be reported') });
    assert.equal(report.outcome, 'ignored');

    const placed = await placeOrder(ORDER, { baseUrl: api.base, fetchImpl, disclosure: error.disclosure });
    assert.match(placed.orderId, /^ORD-\d+$/);
    assert.equal(sent.length, 2);
    const { kidAcknowledgement, ...resubmitted } = sent[1];
    assert.deepEqual(resubmitted, sent[0]);
    assert.deepEqual(kidAcknowledgement, { kidVersion: error.disclosure.kidVersion, disclosureToken: error.disclosure.token });
    assert.equal('kidAcknowledgement' in sent[0], false);
  } finally {
    await api.close();
  }
});

test('P2: cancelling at the KID step places nothing and raises no platform failure', async () => {
  const api = await startServer();
  try {
    const before = (await api.call('GET', '/api/wealth/orders')).body.orders.length;
    const error = await disclosureFor(ORDER, { baseUrl: api.base });
    assert.equal(error.kind, 'disclosure');
    assert.equal(error.isPlatformFailure, false);
    assert.equal((await api.call('GET', '/api/wealth/orders')).body.orders.length, before);
  } finally {
    await api.close();
  }
});

test('P3: the client never sends a disclosure token it was not issued for this order', async () => {
  const api = await startServer();
  try {
    const { sent, fetchImpl } = recordingFetch();
    const issued = (await disclosureFor(ORDER, { baseUrl: api.base, fetchImpl })).disclosure;
    await assert.rejects(placeOrder(OTHER_FUND, { baseUrl: api.base, fetchImpl, disclosure: issued }), (error) => error instanceof OrderError && error.kind === 'invalid' && !error.isPlatformFailure);
    assert.equal(sent.length, 1, 'a mismatched token never leaves the client');

    const fresh = await disclosureFor(OTHER_FUND, { baseUrl: api.base, fetchImpl });
    assert.equal('kidAcknowledgement' in sent[1], false, 'tokens are not cached between orders');
    assert.notEqual(fresh.disclosure.token, issued.token);
    assert.equal(fresh.disclosure.isin, OTHER_FUND.isin);
  } finally {
    await api.close();
  }
});

test('P4: an expired disclosure is 403 DISCLOSURE_TOKEN_INVALID with a fresh disclosure, never a platform failure', async () => {
  const api = await startServer({ disclosureTtlSeconds: 0 });
  try {
    const first = await disclosureFor(ORDER, { baseUrl: api.base });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const expired = await disclosureFor(ORDER, { baseUrl: api.base, disclosure: first.disclosure });
    assert.equal(expired.kind, 'disclosure');
    assert.equal(expired.status, 403);
    assert.equal(expired.backendCode, DISCLOSURE_TOKEN_INVALID);
    assert.equal(expired.isPlatformFailure, false);
    assert.notEqual(expired.disclosure.token, first.disclosure.token);
    const report = await reportFailure(expired, ORDER, { config: REPORTING_ON, fetchImpl: () => assert.fail('expired token must not be reported') });
    assert.equal(report.outcome, 'ignored');
  } finally {
    await api.close();
  }
});

test('a 403 without a disclosure is still a reported platform failure', async () => {
  const fetchImpl = async () => ({ status: 403, json: async () => ({ code: 'ACCOUNT_RESTRICTED', requestId: 'req-9' }) });
  await assert.rejects(placeOrder(ORDER, { fetchImpl }), (error) => error.kind === 'rejected' && error.isPlatformFailure);
});
