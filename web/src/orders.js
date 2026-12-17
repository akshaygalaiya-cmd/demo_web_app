// Orders client shared by every web screen. Mirrors OrderService on Android and iOS.
export const CLIENT_ERROR_CODE = 'LWM-ORD-4031';
export const CHANNEL = 'lloyds-wealth-web';
export const DISCLOSURE_CODES = ['KID_ACKNOWLEDGEMENT_REQUIRED', 'DISCLOSURE_TOKEN_INVALID'];

export class OrderError extends Error {
  /**
   * kind: 'invalid' (inline, user can fix), 'disclosure' (CTL-WM-207: show the KID and resubmit),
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

/**
 * Places a BUY order. Resolves with the accepted order, throws OrderError otherwise.
 * `disclosure` is the one issued by the 403 for this same order; it is turned into
 * `kidAcknowledgement` and never sent for a different fund.
 */
export async function placeOrder({ accountId, isin, amountPence }, { disclosure = null, baseUrl = '', fetchImpl = fetch } = {}) {
  if (disclosure && disclosure.isin !== isin) throw new Error(`Disclosure for ${disclosure.isin} cannot acknowledge an order for ${isin}`);
  const payload = { accountId, isin, side: 'BUY', amountPence, channel: CHANNEL };
  if (disclosure) payload.kidAcknowledgement = { kidVersion: disclosure.kidVersion, disclosureToken: disclosure.token };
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
  if (response.status === 403 && DISCLOSURE_CODES.includes(body.code) && body.disclosure?.token) {
    throw new OrderError('disclosure', { ...details, disclosure: body.disclosure });
  }
  throw new OrderError('rejected', details);
}
