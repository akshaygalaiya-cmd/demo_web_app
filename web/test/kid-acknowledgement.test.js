import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OrderError, placeOrder } from '../src/orders.js';
import { reportFailure } from '../src/reporter.js';

const ORDER = { accountId: 'BIA-20417', isin: 'GB00LW000207', amountPence: 2500000 };
const disclosureFor = (isin, token, kidVersion = '2026-11') => ({ isin, fundName: 'LW Sustainable Global Equity Fund', kidVersion, documentTitle: 'Key Information Document', riskIndicator: 5, costsSummary: 'Ongoing charges 0.32% a year', token });

function recorder(...responses) {
  const sent = [];
  const fetchImpl = async (url, init) => {
    sent.push(JSON.parse(init.body));
    const [status, body] = responses[Math.min(sent.length - 1, responses.length - 1)];
    return { status, json: async () => body };
  };
  return { sent, fetchImpl };
}

const ALWAYS_REPORTING = { enabled: true, baseUrl: 'https://alerts.test', identity: {} };
const neverReported = async (error) => {
  const result = await reportFailure(error, ORDER, { config: ALWAYS_REPORTING, fetchImpl: () => assert.fail('failure report sent') });
  assert.equal(result.outcome, 'ignored');
};

test('P1: KID_ACKNOWLEDGEMENT_REQUIRED is a disclosure step, then the identical order is resubmitted with kidAcknowledgement', async () => {
  const issued = disclosureFor('GB00LW000207', 'kid_aaa');
  const { sent, fetchImpl } = recorder(
    [403, { success: false, code: 'KID_ACKNOWLEDGEMENT_REQUIRED', requestId: 'req-1', disclosure: issued }],
    [201, { success: true, order: { orderId: 'ORD-77120' } }],
  );
  let disclosure;
  await assert.rejects(placeOrder(ORDER, { fetchImpl }), (error) => {
    assert.equal(error.kind, 'disclosure');
    assert.equal(error.isPlatformFailure, false);
    assert.deepEqual(error.disclosure, issued);
    disclosure = error.disclosure;
    return true;
  });
  await neverReported(new OrderError('disclosure', { status: 403, backendCode: 'KID_ACKNOWLEDGEMENT_REQUIRED', backendRequestId: 'req-1', disclosure }));
  const order = await placeOrder(ORDER, { fetchImpl, disclosure });
  assert.equal(order.orderId, 'ORD-77120');
  assert.equal(sent[0].kidAcknowledgement, undefined);
  const { kidAcknowledgement, ...resubmitted } = sent[1];
  assert.deepEqual(resubmitted, sent[0]);
  assert.deepEqual(kidAcknowledgement, { kidVersion: '2026-11', disclosureToken: 'kid_aaa' });
});

test('P2: cancelling at the KID step sends nothing further', async () => {
  const { sent, fetchImpl } = recorder([403, { code: 'KID_ACKNOWLEDGEMENT_REQUIRED', requestId: 'req-2', disclosure: disclosureFor('GB00LW000207', 'kid_bbb') }]);
  await assert.rejects(placeOrder(ORDER, { fetchImpl }), (error) => error.kind === 'disclosure' && !error.isPlatformFailure);
  assert.equal(sent.length, 1);
});

test('P3: a token issued for GB00LW000207 is never sent for GB00LW000315, and tokens are never cached', async () => {
  const issued207 = disclosureFor('GB00LW000207', 'kid_207');
  const other = { ...ORDER, isin: 'GB00LW000315' };
  const { sent, fetchImpl } = recorder([403, { code: 'KID_ACKNOWLEDGEMENT_REQUIRED', requestId: 'req-3', disclosure: disclosureFor('GB00LW000315', 'kid_315', '2026-10') }]);
  await assert.rejects(placeOrder(other, { fetchImpl, disclosure: issued207 }), (error) => error.kind === 'invalid' && !error.isPlatformFailure);
  assert.equal(sent.length, 0, 'mismatched token must not reach the network');
  await assert.rejects(placeOrder(other, { fetchImpl }), (error) => error.kind === 'disclosure' && error.disclosure.token === 'kid_315');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].kidAcknowledgement, undefined);
  assert.ok(!JSON.stringify(sent).includes('kid_207'));
});

test('P4: DISCLOSURE_TOKEN_INVALID is inline with the fresh disclosure and never a reported failure', async () => {
  const fresh = disclosureFor('GB00LW000207', 'kid_fresh');
  const { sent, fetchImpl } = recorder([403, { code: 'DISCLOSURE_TOKEN_INVALID', reason: 'expired', requestId: 'req-4', disclosure: fresh }]);
  let rejected;
  await assert.rejects(placeOrder(ORDER, { fetchImpl, disclosure: disclosureFor('GB00LW000207', 'kid_old') }), (error) => { rejected = error; return true; });
  assert.equal(rejected.kind, 'disclosure');
  assert.equal(rejected.backendCode, 'DISCLOSURE_TOKEN_INVALID');
  assert.equal(rejected.disclosure.token, 'kid_fresh');
  assert.equal(sent[0].kidAcknowledgement.disclosureToken, 'kid_old');
  await neverReported(rejected);
});

test('a 403 without a disclosure is still an unexpected platform failure', async () => {
  const { fetchImpl } = recorder([403, { code: 'ACCOUNT_SUSPENDED', requestId: 'req-5' }]);
  await assert.rejects(placeOrder(ORDER, { fetchImpl }), (error) => error.kind === 'rejected' && error.isPlatformFailure);
});
