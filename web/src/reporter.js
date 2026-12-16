// Reports platform failures to the event-driven Devin alert bridge.
// Same identity contract and payload as FailureReporter on Android and iOS.
import { CHANNEL, CLIENT_ERROR_CODE } from './orders.js';

export const SOURCE = 'lloyds-wealth/web';
export const SERVICE = 'customer-lloyds-wealth';
export const APP_VERSION = '26.12.1';
export const RELEASE = `lloyds-wealth-web@${APP_VERSION}`;
export const REPORT_PATH = '/api/lloyds/wealth/error';

/**
 * Reporting is off unless an alert base URL is configured (VITE_LLOYDS_ALERT_BASE_URL at
 * build time or localStorage "lloydsWealth.alertBaseURL"), so local runs never page anyone.
 * `?reports=off` or localStorage "lloydsWealth.disableFailureReports" = "1" force it off.
 */
export function reporterConfig({ env = {}, storage, search = '' } = {}) {
  const read = (key) => (storage && storage.getItem(key)) || '';
  const baseUrl = read('lloydsWealth.alertBaseURL') || env.VITE_LLOYDS_ALERT_BASE_URL || '';
  const disabled = new URLSearchParams(search).get('reports') === 'off'
    || read('lloydsWealth.disableFailureReports') === '1'
    || env.VITE_LLOYDS_DISABLE_FAILURE_REPORTS === '1';
  return {
    baseUrl: baseUrl.replace(/\/$/, ''),
    enabled: Boolean(baseUrl) && !disabled,
    identity: {
      devinUserId: read('lloydsWealth.devinUserId'),
      devinEmail: read('lloydsWealth.devinEmail') || 'akshay.galaiya@cognition.ai',
      devinOrgId: read('lloydsWealth.devinOrgId') || 'org_69IXJFLrljx8zSAw',
    },
  };
}

/** Client names never leave the device; the bridge only needs order and request identifiers. */
export function buildPayload(error, order, { identity = {}, userAgent = '' } = {}) {
  return {
    source: SOURCE,
    service: SERVICE,
    platform: 'web',
    environment: 'prod',
    release: RELEASE,
    appName: 'Lloyds Wealth',
    appVersion: APP_VERSION,
    screen: 'review_order',
    action: 'confirm_order',
    channel: CHANNEL,
    errorType: 'OrderRejected',
    errorCode: CLIENT_ERROR_CODE,
    errorMessage: `${CLIENT_ERROR_CODE}: wealth order rejected (${error.backendCode || 'unknown'})`,
    backendCode: error.backendCode || 'unknown',
    backendStatus: error.status,
    backendRequestId: error.backendRequestId || '',
    accountId: order.accountId,
    isin: order.isin,
    amountPence: order.amountPence,
    stackTrace: (error.stack || '').slice(0, 4000),
    device: 'web',
    osVersion: userAgent.slice(0, 64),
    ...identity,
  };
}

/** Resolves with { outcome: 'suppressed' | 'delivered' | 'failed', reference? }. */
export async function reportFailure(error, order, { config, fetchImpl = fetch, userAgent = '' } = {}) {
  if (!error.isPlatformFailure) return { outcome: 'ignored' };
  if (!config.enabled) return { outcome: 'suppressed' };
  try {
    const response = await fetchImpl(`${config.baseUrl}${REPORT_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildPayload(error, order, { identity: config.identity, userAgent })),
    });
    const body = await response.json().catch(() => ({}));
    return { outcome: 'delivered', status: response.status, reference: body.reference || '' };
  } catch (failure) {
    return { outcome: 'failed', message: failure.message };
  }
}
