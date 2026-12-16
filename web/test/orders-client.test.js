import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OrderError, placeOrder, CLIENT_ERROR_CODE } from '../src/orders.js';
import { buildPayload, reportFailure, reporterConfig, SERVICE, SOURCE } from '../src/reporter.js';

const ORDER = { accountId: 'BIA-20417', isin: 'GB00LW000207', amountPence: 2500000 };
const respond = (status, body) => async () => ({ status, json: async () => body });

test('placeOrder resolves with the accepted order', async () => {
  const order = await placeOrder(ORDER, { fetchImpl: respond(201, { success: true, order: { orderId: 'ORD-77120' } }) });
  assert.equal(order.orderId, 'ORD-77120');
});

test('400 and 422 are inline validation errors and never platform failures', async () => {
  for (const status of [400, 422]) {
    await assert.rejects(placeOrder(ORDER, { fetchImpl: respond(status, { code: 'INVALID_ORDER', requestId: 'r1' }) }), (error) => {
      assert.equal(error.kind, 'invalid');
      assert.equal(error.isPlatformFailure, false);
      return true;
    });
  }
});

test('an unexpected backend rejection is a platform failure with the client reference', async () => {
  await assert.rejects(placeOrder(ORDER, { fetchImpl: respond(500, { code: 'ORDER_ENGINE_UNAVAILABLE', requestId: 'req-1' }) }), (error) => {
    assert.equal(error.kind, 'rejected');
    assert.equal(error.isPlatformFailure, true);
    assert.equal(error.reference, `${CLIENT_ERROR_CODE} · Ref: req-1`);
    return true;
  });
});

test('connectivity failures stay local', async () => {
  await assert.rejects(placeOrder(ORDER, { fetchImpl: async () => { throw new Error('offline'); } }), (error) => error.kind === 'unavailable' && !error.isPlatformFailure);
});

test('reporting is off unless an alert base URL is configured, and ?reports=off wins', () => {
  assert.equal(reporterConfig({}).enabled, false);
  const storage = { getItem: (key) => (key === 'lloydsWealth.alertBaseURL' ? 'https://example.test/' : null) };
  assert.equal(reporterConfig({ storage }).enabled, true);
  assert.equal(reporterConfig({ storage }).baseUrl, 'https://example.test');
  assert.equal(reporterConfig({ storage, search: '?reports=off' }).enabled, false);
});

test('payload carries the client identity contract and no client names', () => {
  const error = new OrderError('rejected', { status: 403, backendCode: 'SOME_CODE', backendRequestId: 'req-2' });
  const payload = buildPayload(error, ORDER, { identity: { devinEmail: 'a@b.c' } });
  assert.equal(payload.source, SOURCE);
  assert.equal(payload.service, SERVICE);
  assert.equal(payload.backendRequestId, 'req-2');
  assert.equal(payload.errorCode, CLIENT_ERROR_CODE);
  assert.ok(!JSON.stringify(payload).includes('Okafor'));
});

test('suppressed reports never hit the network', async () => {
  const error = new OrderError('rejected', { status: 500, backendCode: 'X', backendRequestId: 'r' });
  const result = await reportFailure(error, ORDER, { config: { enabled: false }, fetchImpl: () => assert.fail('network used') });
  assert.equal(result.outcome, 'suppressed');
});
