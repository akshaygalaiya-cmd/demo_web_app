import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { ORDER, startServer } from './helpers.js';

let api;
before(async () => { api = await startServer(); });
after(() => api.close());

const acknowledge = (disclosure, overrides = {}) => ({ ...ORDER, kidAcknowledgement: { kidVersion: disclosure.kidVersion, disclosureToken: disclosure.token }, ...overrides });

test('an order for a KID fund without acknowledgement is refused with a disclosure token', async () => {
  const { status, body } = await api.call('POST', '/api/wealth/orders', ORDER);
  assert.equal(status, 403);
  assert.equal(body.code, 'KID_ACKNOWLEDGEMENT_REQUIRED');
  assert.ok(body.requestId);
  assert.equal(body.disclosure.isin, 'GB00LW000207');
  assert.equal(body.disclosure.kidVersion, '2026-11');
  assert.equal(body.disclosure.acknowledgementField, 'kidAcknowledgement');
  assert.match(body.disclosure.token, /^kid_[0-9a-f]{24}$/);
});

test('the identical order with the acknowledgement is accepted once', async () => {
  const first = await api.call('POST', '/api/wealth/orders', ORDER);
  const placed = await api.call('POST', '/api/wealth/orders', acknowledge(first.body.disclosure));
  assert.equal(placed.status, 201);
  assert.equal(placed.body.order.status, 'Accepted');
  const replay = await api.call('POST', '/api/wealth/orders', acknowledge(first.body.disclosure));
  assert.equal(replay.status, 403);
  assert.equal(replay.body.code, 'DISCLOSURE_TOKEN_INVALID');
  assert.equal(replay.body.reason, 'reused');
});

test('a token is bound to its fund, account and amount', async () => {
  const first = await api.call('POST', '/api/wealth/orders', ORDER);
  const otherFund = await api.call('POST', '/api/wealth/orders', acknowledge(first.body.disclosure, { isin: 'GB00LW000315' }));
  assert.equal(otherFund.status, 403);
  assert.equal(otherFund.body.reason, 'order-mismatch');
  const otherAmount = await api.call('POST', '/api/wealth/orders', acknowledge(first.body.disclosure, { amountPence: 2400000 }));
  assert.equal(otherAmount.body.reason, 'order-mismatch');
});

test('a stale KID version is refused with a fresh disclosure', async () => {
  const first = await api.call('POST', '/api/wealth/orders', ORDER);
  const stale = await api.call('POST', '/api/wealth/orders', { ...ORDER, kidAcknowledgement: { kidVersion: '2026-05', disclosureToken: first.body.disclosure.token } });
  assert.equal(stale.status, 403);
  assert.equal(stale.body.reason, 'stale-kid-version');
  assert.match(stale.body.disclosure.token, /^kid_/);
});

test('an expired token is refused', async () => {
  const shortLived = await startServer({ disclosureTtlSeconds: 0 });
  try {
    const first = await shortLived.call('POST', '/api/wealth/orders', ORDER);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const late = await shortLived.call('POST', '/api/wealth/orders', acknowledge(first.body.disclosure));
    assert.equal(late.body.reason, 'expired');
  } finally {
    await shortLived.close();
  }
});
