import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { ORDER, startServer } from './helpers.js';

let api;
before(async () => { api = await startServer(); });
after(() => api.close());

test('portfolio returns the synthetic client, accounts and ready-to-invest order', async () => {
  const { status, body } = await api.call('GET', '/api/wealth/portfolio');
  assert.equal(status, 200);
  assert.equal(body.client.company, 'Hartwell Engineering Ltd');
  assert.equal(body.totalWealthPence, 128451620);
  assert.deepEqual(body.readyToInvest, { accountId: 'BIA-20417', isin: 'GB00LW000207', amountPence: 2500000 });
});

test('rejects malformed orders inline with 400 INVALID_ORDER', async () => {
  const { status, body } = await api.call('POST', '/api/wealth/orders', { ...ORDER, side: 'SELL' });
  assert.equal(status, 400);
  assert.equal(body.code, 'INVALID_ORDER');
});

test('rejects orders above the available cash with 422', async () => {
  const { status, body } = await api.call('POST', '/api/wealth/orders', { ...ORDER, amountPence: 2500001 });
  assert.equal(status, 422);
  assert.equal(body.code, 'INSUFFICIENT_CASH');
});

test('a fund without a KID requirement is placed directly', async () => {
  const { status, body } = await api.call('POST', '/api/wealth/orders', { ...ORDER, isin: 'GB00LW000420', amountPence: 100000 });
  assert.equal(status, 201);
  assert.equal(body.order.status, 'Accepted');
  assert.equal(body.order.estimatedUnits, 1000);
});
