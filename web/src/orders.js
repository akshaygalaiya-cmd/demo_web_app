// Orders client shared by every web screen. Mirrors OrderService on Android and iOS.
export const CLIENT_ERROR_CODE = 'LWM-ORD-4031';
export const CHANNEL = 'lloyds-wealth-web';

export class OrderError extends Error {
  /**
   * kind: 'invalid' (inline, user can fix), 'rejected' (unexpected backend rejection,
   * a platform failure that is reported) or 'unavailable' (connectivity, stays local).
   */
  constructor(kind, { status = 0, backendCode = '', backendRequestId = '', message = '' } = {}) {
    super(message || `${CLIENT_ERROR_CODE}: order rejected (${backendCode || kind})`);
    this.name = 'OrderRejected';
    this.kind = kind;
    this.status = status;
    this.backendCode = backendCode;
    this.backendRequestId = backendRequestId;
  }

  get isPlatformFailure() {
    return this.kind === 'rejected' && Boolean(this.backendRequestId);
  }

  get reference() {
    return this.backendRequestId ? `${CLIENT_ERROR_CODE} · Ref: ${this.backendRequestId}` : CLIENT_ERROR_CODE;
  }
}

/** Places a BUY order. Resolves with the accepted order, throws OrderError otherwise. */
export async function placeOrder({ accountId, isin, amountPence }, { baseUrl = '', fetchImpl = fetch } = {}) {
  let response;
  let body;
  try {
    response = await fetchImpl(`${baseUrl}/api/wealth/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId, isin, side: 'BUY', amountPence, channel: CHANNEL }),
    });
    body = await response.json().catch(() => ({}));
  } catch (error) {
    throw new OrderError('unavailable', { message: error.message });
  }

  if (response.status === 201 && body.success) return body.order;
  const details = { status: response.status, backendCode: body.code || '', backendRequestId: body.requestId || '', message: body.error };
  if (response.status === 400 || response.status === 422) throw new OrderError('invalid', details);
  throw new OrderError('rejected', details);
}
