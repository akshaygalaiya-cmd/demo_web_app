// Orders client shared by every web screen. Mirrors OrderService on Android and iOS.
export const CLIENT_ERROR_CODE = 'LWM-ORD-4031';
export const CHANNEL = 'lloyds-wealth-web';
export const KID_REQUIRED = 'KID_ACKNOWLEDGEMENT_REQUIRED';
export const DISCLOSURE_TOKEN_INVALID = 'DISCLOSURE_TOKEN_INVALID';

export class OrderError extends Error {
  /**
   * kind: 'invalid' (inline, user can fix), 'disclosure' (CTL-WM-207 KID step, carries a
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
 * The acknowledgement for `order`, using only the disclosure issued for that exact order
 * (account, ISIN, amount). Returns null for any other order so a token is never reused (P3).
 */
export function kidAcknowledgementFor(order, issued) {
  const issuedFor = issued?.order;
  if (!issuedFor || issuedFor.accountId !== order.accountId || issuedFor.isin !== order.isin || issuedFor.amountPence !== order.amountPence) return null;
  if (issued.disclosure?.isin !== order.isin) return null;
  return { kidVersion: issued.disclosure.kidVersion, disclosureToken: issued.disclosure.token };
}

/**
 * Places a BUY order. Resolves with the accepted order, throws OrderError otherwise.
 * Pass `issued` ({ order, disclosure } from a previous 403) to resubmit with the KID acknowledgement.
 */
export async function placeOrder({ accountId, isin, amountPence }, { baseUrl = '', fetchImpl = fetch, issued = null } = {}) {
  const order = { accountId, isin, side: 'BUY', amountPence, channel: CHANNEL };
  const kidAcknowledgement = kidAcknowledgementFor(order, issued);
  if (kidAcknowledgement) order.kidAcknowledgement = kidAcknowledgement;
  let response;
  let body;
  try {
    response = await fetchImpl(`${baseUrl}/api/wealth/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(order),
    });
    body = await response.json().catch(() => ({}));
  } catch (error) {
    throw new OrderError('unavailable', { message: error.message });
  }

  if (response.status === 201 && body.success) return body.order;
  const details = { status: response.status, backendCode: body.code || '', backendRequestId: body.requestId || '', message: body.error };
  if (response.status === 400 || response.status === 422) throw new OrderError('invalid', details);
  if (response.status === 403 && [KID_REQUIRED, DISCLOSURE_TOKEN_INVALID].includes(body.code) && body.disclosure) {
    throw new OrderError('disclosure', { ...details, disclosure: body.disclosure });
  }
  throw new OrderError('rejected', details);
}
