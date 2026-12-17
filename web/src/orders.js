// Orders client shared by every web screen. Mirrors OrderService on Android and iOS.
export const CLIENT_ERROR_CODE = 'LWM-ORD-4031';
export const CHANNEL = 'lloyds-wealth-web';

export class OrderError extends Error {
  /**
   * kind: 'invalid' (inline, user can fix), 'disclosure' (CTL-WM-207: show the KID sheet with
   * `disclosure`), 'rejected' (unexpected backend rejection, a platform failure that is reported)
   * or 'unavailable' (connectivity, stays local).
   */
  constructor(kind, { status = 0, backendCode = '', backendRequestId = '', message = '', disclosure = null } = {}) {
    super(message || `${CLIENT_ERROR_CODE}: order rejected (${backendCode || kind})`);
    this.name = 'OrderRejected';
    this.kind = kind;
    this.status = status;
    this.backendCode = backendCode;
    this.backendRequestId = backendRequestId;
    this.disclosure = disclosure;
  }

  get isPlatformFailure() {
    return this.kind === 'rejected' && Boolean(this.backendRequestId);
  }

  get reference() {
    return this.backendRequestId ? `${CLIENT_ERROR_CODE} · Ref: ${this.backendRequestId}` : CLIENT_ERROR_CODE;
  }
}

export const DISCLOSURE_CODES = ['KID_ACKNOWLEDGEMENT_REQUIRED', 'DISCLOSURE_TOKEN_INVALID'];

// Each disclosure token is single use and bound by the orders API to the order it was issued for.
const issuedFor = new WeakMap();

/**
 * Places a BUY order. Resolves with the accepted order, throws OrderError otherwise.
 * Pass the `disclosure` from a 'disclosure' OrderError for this same order to acknowledge the KID.
 */
export async function placeOrder({ accountId, isin, amountPence }, { baseUrl = '', fetchImpl = fetch, disclosure = null } = {}) {
  const payload = { accountId, isin, side: 'BUY', amountPence, channel: CHANNEL };
  if (disclosure) {
    const bound = issuedFor.get(disclosure);
    if (!bound || bound.accountId !== accountId || bound.isin !== isin || bound.amountPence !== amountPence) {
      throw new OrderError('invalid', { message: 'This Key Information Document was not issued for this order.' });
    }
    payload.kidAcknowledgement = { kidVersion: disclosure.kidVersion, disclosureToken: disclosure.token };
  }
  let response;
  let body;
  try {
    response = await fetchImpl(`${baseUrl}/api/wealth/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    body = await response.json().catch(() => ({}));
  } catch (error) {
    throw new OrderError('unavailable', { message: error.message });
  }

  if (response.status === 201 && body.success) return body.order;
  const details = { status: response.status, backendCode: body.code || '', backendRequestId: body.requestId || '', message: body.error };
  if (response.status === 400 || response.status === 422) throw new OrderError('invalid', details);
  if (response.status === 403 && DISCLOSURE_CODES.includes(body.code) && body.disclosure && typeof body.disclosure === 'object') {
    issuedFor.set(body.disclosure, { accountId, isin, amountPence });
    throw new OrderError('disclosure', { ...details, disclosure: body.disclosure });
  }
  throw new OrderError('rejected', details);
}
