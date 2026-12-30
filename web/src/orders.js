// Orders client shared by every web screen. Mirrors OrderService on Android and iOS.
export const CLIENT_ERROR_CODE = 'LWM-ORD-4031';
export const CHANNEL = 'lloyds-wealth-web';
// CTL-WM-207: these 403s carry a KID disclosure the client must show, so they are never platform failures.
export const DISCLOSURE_CODES = ['KID_ACKNOWLEDGEMENT_REQUIRED', 'DISCLOSURE_TOKEN_INVALID'];

export class OrderError extends Error {
  /**
   * kind: 'invalid' (inline, user can fix), 'disclosure' (KID must be shown and acknowledged,
   * `disclosure` is set), 'rejected' (unexpected backend rejection, a platform failure that is
   * reported) or 'unavailable' (connectivity, stays local).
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
 * Returns the identical order plus the KID acknowledgement for the disclosure issued for it.
 * The token is single-use and bound to this order, so it is never cached or sent for another fund.
 */
export function acknowledgeKid(order, disclosure) {
  if (!disclosure?.token || disclosure.isin !== order.isin) throw new Error('KID disclosure was not issued for this order');
  return {
    accountId: order.accountId,
    isin: order.isin,
    amountPence: order.amountPence,
    kidAcknowledgement: { kidVersion: disclosure.kidVersion, disclosureToken: disclosure.token },
  };
}

/** Places a BUY order. Resolves with the accepted order, throws OrderError otherwise. */
export async function placeOrder({ accountId, isin, amountPence, kidAcknowledgement }, { baseUrl = '', fetchImpl = fetch } = {}) {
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
