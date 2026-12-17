// Orders client shared by every web screen. Mirrors OrderService on Android and iOS.
export const CLIENT_ERROR_CODE = 'LWM-ORD-4031';
export const CHANNEL = 'lloyds-wealth-web';
export const KID_ACKNOWLEDGEMENT_REQUIRED = 'KID_ACKNOWLEDGEMENT_REQUIRED';
export const DISCLOSURE_TOKEN_INVALID = 'DISCLOSURE_TOKEN_INVALID';

export class OrderError extends Error {
  /**
   * kind: 'invalid' (inline, user can fix), 'disclosure' (CTL-WM-207 KID step, carries a fresh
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

/**
 * Places a BUY order. Resolves with the accepted order, throws OrderError otherwise.
 * `disclosure` is the one returned by the 403 for this exact order; its token is sent once as
 * `kidAcknowledgement` and never cached, so a token is never sent for another fund or amount.
 */
export async function placeOrder({ accountId, isin, amountPence }, { baseUrl = '', fetchImpl = fetch, disclosure = null } = {}) {
  const payload = { accountId, isin, side: 'BUY', amountPence, channel: CHANNEL };
  if (disclosure) {
    if (disclosure.isin !== isin || !disclosure.token) {
      throw new OrderError('invalid', { message: 'This document does not match your order. Please review your order again.' });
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
  if (response.status === 403 && [KID_ACKNOWLEDGEMENT_REQUIRED, DISCLOSURE_TOKEN_INVALID].includes(body.code) && body.disclosure) {
    throw new OrderError('disclosure', { ...details, disclosure: body.disclosure });
  }
  throw new OrderError('rejected', details);
}
