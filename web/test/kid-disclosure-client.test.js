// LWM-ORD-4031 remediation: the web client handles CTL-WM-207 (403 KID_ACKNOWLEDGEMENT_REQUIRED) as a KID step.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kidAcknowledgementFor, placeOrder } from '../src/orders.js';
import { reportFailure } from '../src/reporter.js';
import { startServer } from '../../backend/test/helpers.js';

const ORDER = { accountId: 'BIA-20417', isin: 'GB00LW000207', amountPence: 2500000 };
const OTHER_FUND = { accountId: 'BIA-20417', isin: 'GB00LW000315', amountPence: 2500000 };
const ENABLED = { enabled: true, baseUrl: 'https://alerts.example.test', identity: {} };

const disclosureFor = (promise) => promise.then(() => assert.fail('expected a KID disclosure'), (error) => {
  assert.equal(error.kind, 'disclosure');
  assert.equal(error.isPlatformFailure, false);
  return error;
});

test('P1: 403 KID_ACKNOWLEDGEMENT_REQUIRED opens the KID step, and the identical order with kidAcknowledgement is placed', async () => {
  const api = await startServer();
  try {
    const sent = [];
    const fetchImpl = async (url, init) => { sent.push(JSON.parse(init.body)); return fetch(url, init); };
    const error = await disclosureFor(placeOrder(ORDER, { baseUrl: api.base, fetchImpl }));
    assert.equal(error.backendCode, 'KID_ACKNOWLEDGEMENT_REQUIRED');
    assert.equal(error.status, 403);
    assert.equal(error.disclosure.isin, ORDER.isin);
    assert.equal(error.disclosure.kidVersion, '2026-11');
    assert.match(error.disclosure.documentTitle, /^Key Information Document · LW Sustainable Global Equity Fund/);
    assert.equal(error.disclosure.riskIndicator, 5);
    assert.ok(error.disclosure.costsSummary);
    assert.equal((await reportFailure(error, ORDER, { config: ENABLED, fetchImpl: () => assert.fail('reported') })).outcome, 'ignored');

    const kidAcknowledgement = kidAcknowledgementFor(ORDER, error.disclosure);
    assert.deepEqual(kidAcknowledgement, { kidVersion: '2026-11', disclosureToken: error.disclosure.token });
    const order = await placeOrder(ORDER, { baseUrl: api.base, fetchImpl, kidAcknowledgement });
    assert.match(order.orderId, /^ORD-\d+$/);

    assert.equal(sent.length, 2);
    assert.equal('kidAcknowledgement' in sent[0], false);
    const { kidAcknowledgement: resent, ...rest } = sent[1];
    assert.deepEqual(rest, sent[0]);
    assert.deepEqual(resent, kidAcknowledgement);
  } finally {
    await api.close();
  }
});

test('P2: cancelling at the KID step places nothing', async () => {
  const api = await startServer();
  try {
    const before = (await api.call('GET', '/api/wealth/orders')).body.orders.length;
    await disclosureFor(placeOrder(ORDER, { baseUrl: api.base }));
    assert.equal((await api.call('GET', '/api/wealth/orders')).body.orders.length, before);
  } finally {
    await api.close();
  }
});

test('P3: a token issued for GB00LW000207 is never sent for GB00LW000315', async () => {
  const api = await startServer();
  try {
    const issued = await disclosureFor(placeOrder(ORDER, { baseUrl: api.base }));
    assert.equal(kidAcknowledgementFor(OTHER_FUND, issued.disclosure), null);
    assert.equal(kidAcknowledgementFor(ORDER, null), null);
    assert.equal(kidAcknowledgementFor(ORDER, { ...issued.disclosure, token: '' }), null);

    const sent = [];
    const fetchImpl = async (url, init) => { sent.push(JSON.parse(init.body)); return fetch(url, init); };
    const other = await disclosureFor(placeOrder(OTHER_FUND, { baseUrl: api.base, fetchImpl }));
    assert.equal(sent[0].kidAcknowledgement, undefined);
    assert.notEqual(other.disclosure.token, issued.disclosure.token);
    assert.equal(kidAcknowledgementFor(OTHER_FUND, other.disclosure).disclosureToken, other.disclosure.token);
  } finally {
    await api.close();
  }
});

test('P4: an expired disclosure answers DISCLOSURE_TOKEN_INVALID with a fresh token, inline and never reported', async () => {
  const api = await startServer({ disclosureTtlSeconds: 1 });
  try {
    const first = await disclosureFor(placeOrder(ORDER, { baseUrl: api.base }));
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const retry = await disclosureFor(placeOrder(ORDER, { baseUrl: api.base, kidAcknowledgement: kidAcknowledgementFor(ORDER, first.disclosure) }));
    assert.equal(retry.status, 403);
    assert.equal(retry.backendCode, 'DISCLOSURE_TOKEN_INVALID');
    assert.notEqual(retry.disclosure.token, first.disclosure.token);
    assert.equal((await reportFailure(retry, ORDER, { config: ENABLED, fetchImpl: () => assert.fail('reported') })).outcome, 'ignored');

    const order = await placeOrder(ORDER, { baseUrl: api.base, kidAcknowledgement: kidAcknowledgementFor(ORDER, retry.disclosure) });
    assert.match(order.orderId, /^ORD-\d+$/);
  } finally {
    await api.close();
  }
});

test('a 403 without a disclosure is still a reported platform failure', async () => {
  const fetchImpl = async () => ({ status: 403, json: async () => ({ code: 'KID_ACKNOWLEDGEMENT_REQUIRED', requestId: 'req-3' }) });
  await assert.rejects(placeOrder(ORDER, { fetchImpl }), (error) => error.kind === 'rejected' && error.isPlatformFailure);
});
