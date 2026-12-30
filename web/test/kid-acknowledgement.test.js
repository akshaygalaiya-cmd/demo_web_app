import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { acknowledgeKid, placeOrder } from '../src/orders.js';
import { reportFailure } from '../src/reporter.js';
import { startServer } from '../../backend/test/helpers.js';

const ORDER = { accountId: 'BIA-20417', isin: 'GB00LW000207', amountPence: 2500000 };
const OTHER_FUND = { accountId: 'BIA-20417', isin: 'GB00LW000315', amountPence: 2500000 };
const DISCLOSURE = { isin: 'GB00LW000207', fundName: 'LW Sustainable Global Equity Fund', kidVersion: '2026-11', token: 'kid_207', documentTitle: 'KID', riskIndicator: 5, costsSummary: 'x' };

function recorder(responses) {
  const sent = [];
  const fetchImpl = async (url, init) => {
    sent.push(JSON.parse(init.body));
    const [status, body] = responses.shift();
    return { status, json: async () => body };
  };
  return { sent, fetchImpl };
}

const reportConfig = { enabled: true, baseUrl: 'https://alerts.test' };
const noNetwork = () => assert.fail('failure report sent');

test('P1 KID_ACKNOWLEDGEMENT_REQUIRED is a disclosure step, not a platform failure, and is never reported', async () => {
  const { fetchImpl } = recorder([[403, { code: 'KID_ACKNOWLEDGEMENT_REQUIRED', requestId: 'req-1', disclosure: DISCLOSURE }]]);
  const error = await placeOrder(ORDER, { fetchImpl }).catch((caught) => caught);
  assert.equal(error.kind, 'disclosure');
  assert.equal(error.isPlatformFailure, false);
  assert.deepEqual(error.disclosure, DISCLOSURE);
  assert.equal((await reportFailure(error, ORDER, { config: reportConfig, fetchImpl: noNetwork })).outcome, 'ignored');
});

test('P1 Confirm and invest resubmits the identical order with kidAcknowledgement and resolves on 201', async () => {
  const { sent, fetchImpl } = recorder([
    [403, { code: 'KID_ACKNOWLEDGEMENT_REQUIRED', requestId: 'req-1', disclosure: DISCLOSURE }],
    [201, { success: true, order: { orderId: 'ORD-77120' } }],
  ]);
  const { disclosure } = await placeOrder(ORDER, { fetchImpl }).catch((caught) => caught);
  const accepted = await placeOrder(acknowledgeKid(ORDER, disclosure), { fetchImpl });
  assert.equal(accepted.orderId, 'ORD-77120');
  const { kidAcknowledgement, ...resubmitted } = sent[1];
  assert.deepEqual(resubmitted, sent[0]);
  assert.deepEqual(kidAcknowledgement, { kidVersion: '2026-11', disclosureToken: 'kid_207' });
});

test('P2 the first submission never carries an acknowledgement, so cancelling places nothing', async () => {
  const { sent, fetchImpl } = recorder([[403, { code: 'KID_ACKNOWLEDGEMENT_REQUIRED', requestId: 'req-1', disclosure: DISCLOSURE }]]);
  await placeOrder(ORDER, { fetchImpl }).catch(() => {});
  assert.equal(sent.length, 1);
  assert.equal('kidAcknowledgement' in sent[0], false);
});

test('P3 a disclosure token is never sent for an order it was not issued for', async () => {
  assert.throws(() => acknowledgeKid(OTHER_FUND, DISCLOSURE), /not issued for this order/);
  assert.throws(() => acknowledgeKid(ORDER, { ...DISCLOSURE, token: '' }), /not issued for this order/);
  const { sent, fetchImpl } = recorder([
    [403, { code: 'KID_ACKNOWLEDGEMENT_REQUIRED', requestId: 'req-1', disclosure: DISCLOSURE }],
    [403, { code: 'KID_ACKNOWLEDGEMENT_REQUIRED', requestId: 'req-2', disclosure: { ...DISCLOSURE, isin: 'GB00LW000315', token: 'kid_315' } }],
  ]);
  await placeOrder(ORDER, { fetchImpl }).catch(() => {});
  await placeOrder(OTHER_FUND, { fetchImpl }).catch(() => {});
  assert.equal('kidAcknowledgement' in sent[1], false);
  assert.ok(!JSON.stringify(sent[1]).includes('kid_207'));
});

test('P4 DISCLOSURE_TOKEN_INVALID with a fresh disclosure stays a disclosure step and is never reported', async () => {
  const fresh = { ...DISCLOSURE, token: 'kid_fresh' };
  const { fetchImpl } = recorder([[403, { code: 'DISCLOSURE_TOKEN_INVALID', reason: 'expired', requestId: 'req-3', disclosure: fresh }]]);
  const error = await placeOrder(acknowledgeKid(ORDER, DISCLOSURE), { fetchImpl }).catch((caught) => caught);
  assert.equal(error.kind, 'disclosure');
  assert.equal(error.backendCode, 'DISCLOSURE_TOKEN_INVALID');
  assert.equal(error.disclosure.token, 'kid_fresh');
  assert.equal((await reportFailure(error, ORDER, { config: reportConfig, fetchImpl: noNetwork })).outcome, 'ignored');
});

test('a 403 without a disclosure is still a reported platform failure', async () => {
  const { fetchImpl } = recorder([[403, { code: 'KID_ACKNOWLEDGEMENT_REQUIRED', requestId: 'req-4' }]]);
  const error = await placeOrder(ORDER, { fetchImpl }).catch((caught) => caught);
  assert.equal(error.kind, 'rejected');
  assert.equal(error.isPlatformFailure, true);
});

test.describe('against the real orders API (CTL-WM-207 unchanged)', () => {
  let api;
  let shortLived;
  before(async () => { api = await startServer(); shortLived = await startServer({ disclosureTtlSeconds: 0 }); });
  after(async () => { await api.close(); await shortLived.close(); });

  test('P1 403 → 201 with the acknowledged identical order', async () => {
    const { disclosure } = await placeOrder(ORDER, { baseUrl: api.base }).catch((caught) => caught);
    assert.equal(disclosure.kidVersion, '2026-11');
    const accepted = await placeOrder(acknowledgeKid(ORDER, disclosure), { baseUrl: api.base });
    assert.match(accepted.orderId, /^ORD-/);
  });

  test('P2 cancelling after the 403 leaves the order book unchanged', async () => {
    const before = (await api.call('GET', '/api/wealth/orders')).body.orders.length;
    await placeOrder(ORDER, { baseUrl: api.base }).catch(() => {});
    assert.equal((await api.call('GET', '/api/wealth/orders')).body.orders.length, before);
  });

  test('P4 an expired token comes back as a disclosure step with a fresh token', async () => {
    const { disclosure } = await placeOrder(ORDER, { baseUrl: shortLived.base }).catch((caught) => caught);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const error = await placeOrder(acknowledgeKid(ORDER, disclosure), { baseUrl: shortLived.base }).catch((caught) => caught);
    assert.equal(error.kind, 'disclosure');
    assert.equal(error.backendCode, 'DISCLOSURE_TOKEN_INVALID');
    assert.notEqual(error.disclosure.token, disclosure.token);
    assert.equal(error.isPlatformFailure, false);
  });
});
