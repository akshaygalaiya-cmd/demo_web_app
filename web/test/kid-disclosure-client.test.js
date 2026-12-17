// LWM-ORD-4031 remediation: CTL-WM-207 KID step on the web orders client (parity P1–P4).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../backend/app.js';
import { DISCLOSURE_TOKEN_INVALID, KID_REQUIRED, kidAcknowledgementFor, placeOrder } from '../src/orders.js';
import { reportFailure } from '../src/reporter.js';

const ORDER = { accountId: 'BIA-20417', isin: 'GB00LW000207', amountPence: 2500000 };
const OTHER = { accountId: 'BIA-20417', isin: 'GB00LW000315', amountPence: 2500000 };
const REPORTING_ON = { enabled: true, baseUrl: 'https://alerts.example.test', identity: {} };

function startApi(options = {}) {
  const server = createApp({ serveWeb: false, ...options }).listen(0);
  return new Promise((resolve) => server.once('listening', () => resolve({
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((done) => server.close(done)),
  })));
}

async function disclosureFor(order, options) {
  try {
    await placeOrder(order, options);
  } catch (error) {
    return error;
  }
  assert.fail('expected a KID disclosure');
}

function recordingFetch(baseFetch = fetch) {
  const bodies = [];
  const fetchImpl = (url, init) => { bodies.push(JSON.parse(init.body)); return baseFetch(url, init); };
  return { bodies, fetchImpl };
}

let api;
before(async () => { api = await startApi(); });
after(() => api.close());

test('P1: 403 KID_ACKNOWLEDGEMENT_REQUIRED is a KID step, then the identical order with the acknowledgement is placed', async () => {
  const { bodies, fetchImpl } = recordingFetch();
  const error = await disclosureFor(ORDER, { baseUrl: api.baseUrl, fetchImpl });
  assert.equal(error.kind, 'disclosure');
  assert.equal(error.status, 403);
  assert.equal(error.backendCode, KID_REQUIRED);
  assert.equal(error.isPlatformFailure, false);
  assert.equal(error.disclosure.kidVersion, '2026-11');
  assert.match(error.disclosure.documentTitle, /Key Information Document/);

  const placed = await placeOrder(ORDER, { baseUrl: api.baseUrl, fetchImpl, issued: { order: ORDER, disclosure: error.disclosure } });
  assert.match(placed.orderId, /^ORD-\d+$/);
  assert.equal(bodies.length, 2);
  const { kidAcknowledgement, ...resubmitted } = bodies[1];
  assert.deepEqual(resubmitted, bodies[0]);
  assert.deepEqual(kidAcknowledgement, { kidVersion: '2026-11', disclosureToken: error.disclosure.token });
});

test('P2: the KID step is never reported, so cancelling it leaves no red card, report or order', async () => {
  const before = (await (await fetch(`${api.baseUrl}/api/wealth/orders`)).json()).orders.length;
  const error = await disclosureFor(ORDER, { baseUrl: api.baseUrl });
  const result = await reportFailure(error, ORDER, { config: REPORTING_ON, fetchImpl: () => assert.fail('failure report sent') });
  assert.equal(result.outcome, 'ignored');
  const afterCount = (await (await fetch(`${api.baseUrl}/api/wealth/orders`)).json()).orders.length;
  assert.equal(afterCount, before);
});

test('P3: a token issued for GB00LW000207 is never sent for another fund or amount', async () => {
  const issued = { order: ORDER, disclosure: (await disclosureFor(ORDER, { baseUrl: api.baseUrl })).disclosure };
  assert.equal(kidAcknowledgementFor(OTHER, issued), null);
  assert.equal(kidAcknowledgementFor({ ...ORDER, amountPence: 1000000 }, issued), null);
  assert.equal(kidAcknowledgementFor({ ...ORDER, accountId: 'BIA-99999' }, issued), null);
  assert.equal(kidAcknowledgementFor(OTHER, { order: OTHER, disclosure: issued.disclosure }), null);

  const { bodies, fetchImpl } = recordingFetch();
  const error = await disclosureFor(OTHER, { baseUrl: api.baseUrl, fetchImpl, issued });
  assert.equal(bodies[0].kidAcknowledgement, undefined);
  assert.equal(error.backendCode, KID_REQUIRED);
  assert.equal(error.disclosure.isin, 'GB00LW000315');
  assert.notEqual(error.disclosure.token, issued.disclosure.token);
});

test('P4: an expired disclosure returns DISCLOSURE_TOKEN_INVALID with a fresh disclosure and is not a platform failure', async () => {
  const shortLived = await startApi({ disclosureTtlSeconds: 1 });
  try {
    const first = await disclosureFor(ORDER, { baseUrl: shortLived.baseUrl });
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const second = await disclosureFor(ORDER, { baseUrl: shortLived.baseUrl, issued: { order: ORDER, disclosure: first.disclosure } });
    assert.equal(second.kind, 'disclosure');
    assert.equal(second.status, 403);
    assert.equal(second.backendCode, DISCLOSURE_TOKEN_INVALID);
    assert.equal(second.isPlatformFailure, false);
    assert.notEqual(second.disclosure.token, first.disclosure.token);
    const result = await reportFailure(second, ORDER, { config: REPORTING_ON, fetchImpl: () => assert.fail('failure report sent') });
    assert.equal(result.outcome, 'ignored');

    const placed = await placeOrder(ORDER, { baseUrl: shortLived.baseUrl, issued: { order: ORDER, disclosure: second.disclosure } });
    assert.match(placed.orderId, /^ORD-\d+$/);
  } finally {
    await shortLived.close();
  }
});

test('other 403s are still platform failures with the LWM-ORD-4031 reference', async () => {
  const respond = async () => ({ status: 403, json: async () => ({ code: 'ACCOUNT_RESTRICTED', requestId: 'req-9' }) });
  const error = await disclosureFor(ORDER, { fetchImpl: respond });
  assert.equal(error.kind, 'rejected');
  assert.equal(error.isPlatformFailure, true);
});
