import crypto from 'node:crypto';

/**
 * CTL-WM-207 · pre-trade KID disclosure (release 26.12).
 *
 * A BUY order for a fund that requires a Key Information Document must carry evidence that
 * the client was shown the current KID version. An order without it is refused with
 * 403 KID_ACKNOWLEDGEMENT_REQUIRED and a single-use disclosure token bound to the order
 * (account, ISIN, amount). The client shows the KID and resubmits the identical order with
 * `kidAcknowledgement: { kidVersion, disclosureToken }`.
 */
export const CONTROL = 'CTL-WM-207 pre-trade KID disclosure';
export const ACKNOWLEDGEMENT_FIELD = 'kidAcknowledgement';

export function createKidDisclosure({ ttlSeconds = 600, now = () => Date.now() } = {}) {
  const tokens = new Map();

  const issue = (order, fund) => {
    const token = `kid_${crypto.randomBytes(12).toString('hex')}`;
    tokens.set(token, { accountId: order.accountId, isin: fund.isin, amountPence: order.amountPence, kidVersion: fund.kidVersion, expiresAt: now() + ttlSeconds * 1000, used: false });
    return {
      isin: fund.isin,
      fundName: fund.name,
      kidVersion: fund.kidVersion,
      kidUrl: `/kid/${fund.isin}-${fund.kidVersion}.pdf`,
      documentTitle: `Key Information Document · ${fund.name} ${fund.shareClass}`,
      riskIndicator: fund.riskIndicator,
      costsSummary: `Ongoing charges ${fund.ocfPct.toFixed(2)}% a year · no dealing charge`,
      acknowledgementField: ACKNOWLEDGEMENT_FIELD,
      token,
      expiresInSeconds: ttlSeconds,
      control: CONTROL,
    };
  };

  /** Returns null when the order may proceed, otherwise the 403 body to send. */
  const check = (order, fund, requestId) => {
    if (!fund.kidRequired) return null;
    const ack = order[ACKNOWLEDGEMENT_FIELD];
    if (!ack || typeof ack !== 'object') {
      return { success: false, code: 'KID_ACKNOWLEDGEMENT_REQUIRED', errorClass: 'DisclosureRequired', requestId, error: `${fund.name} requires the client to acknowledge the current KID before dealing.`, disclosure: issue(order, fund) };
    }
    const entry = tokens.get(ack.disclosureToken);
    let reason = '';
    if (!entry) reason = 'unknown';
    else if (entry.used) reason = 'reused';
    else if (entry.expiresAt < now()) reason = 'expired';
    else if (entry.isin !== fund.isin || entry.accountId !== order.accountId || entry.amountPence !== order.amountPence) reason = 'order-mismatch';
    else if (ack.kidVersion !== fund.kidVersion) reason = 'stale-kid-version';
    if (reason) {
      return { success: false, code: 'DISCLOSURE_TOKEN_INVALID', errorClass: 'DisclosureRequired', reason, requestId, error: 'The disclosure has expired or does not match this order. Review the KID again.', disclosure: issue(order, fund) };
    }
    entry.used = true;
    return null;
  };

  return { check };
}
