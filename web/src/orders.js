// Orders client shared by every web screen. Mirrors OrderService on Android and iOS.
export const CLIENT_ERROR_CODE = 'LWM-ORD-4031';
export const CHANNEL = 'lloyds-wealth-web';

export class OrderError extends Error {
  /**
   * kind: 'invalid' (inline, user can fix), 'disclosure' (CTL-WM-207 KID step, never reported),
   * 'rejected' (unexpected backend rejection, a platform failure that is reported) or
   * 'unavailable' (connectivity, stays local).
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

/**
 * CTL-WM-207: builds the kidAcknowledgement for `order` from the disclosure the backend issued
 * for that exact order (account, ISIN, amount). Returns null for any other order so a token is
 * never cached, reused or sent for a different fund or amount.
 */
export function kidAcknowledgementFor(order, pending) {
  const disclosure = pending?.disclosure;
  if (!disclosure?.token || !pending.order) return null;
  const sameOrder = pending.order.accountId === order.accountId && pending.order.isin === order.isin
    && pending.order.amountPence === order.amountPence && disclosure.isin === order.isin;
  return sameOrder ? { kidVersion: disclosure.kidVersion, disclosureToken: disclosure.token } : null;
}

/**
 * Places a BUY order. Resolves with the accepted order, throws OrderError otherwise.
 * `kidAcknowledgement` is only sent when given (see kidAcknowledgementFor).
 */
export async function placeOrder({ accountId, isin, amountPence }, { baseUrl = '', fetchImpl = fetch, kidAcknowledgement = null } = {}) {
  let response;
  let body;
  try {
    response = await fetchImpl(`${baseUrl}/api/wealth/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId, isin, side: 'BUY', amountPence, channel: CHANNEL, ...(kidAcknowledgement && { kidAcknowledgement }) }),
    });
    body = await response.json().catch(() => ({}));
  } catch (error) {
    throw new OrderError('unavailable', { message: error.message });
  }

  if (response.status === 201 && body.success) return body.order;
  const details = { status: response.status, backendCode: body.code || '', backendRequestId: body.requestId || '', message: body.error };
  if (response.status === 400 || response.status === 422) throw new OrderError('invalid', details);
  if (response.status === 403 && DISCLOSURE_CODES.includes(body.code) && body.disclosure?.token) {
    throw new OrderError('disclosure', { ...details, disclosure: body.disclosure });
  }
  throw new OrderError('rejected', details);
}
