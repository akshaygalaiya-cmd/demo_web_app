import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createKidDisclosure } from './kid-disclosure.js';
import { ACCOUNTS, CLIENT, FUNDS, HOLDINGS, PAYMENTS, READY_TO_INVEST, totalWealthPence } from './data.js';

export const RELEASE = '26.12';
const WEB_DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'dist');

/**
 * Lloyds Wealth shared orders API. Every client (web, Android, iOS) talks to this
 * service; it is the only backend in the demo estate.
 */
export function createApp({ serveWeb = true, disclosureTtlSeconds = Number(process.env.DISCLOSURE_TTL_SECONDS || 600) } = {}) {
  const app = express();
  const orders = [];
  const kidDisclosure = createKidDisclosure({ ttlSeconds: disclosureTtlSeconds });
  app.use(express.json({ limit: '32kb' }));
  app.use((req, res, next) => {
    req.requestId = crypto.randomUUID();
    res.set('X-Request-Id', req.requestId);
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Access-Control-Allow-Headers', 'Content-Type');
    res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    return next();
  });

  app.get('/api/wealth/health', (req, res) => res.json({ ok: true, release: RELEASE }));

  app.get('/api/wealth/portfolio', (req, res) => res.json({
    requestId: req.requestId,
    client: CLIENT,
    totalWealthPence: totalWealthPence(),
    monthChangePence: 1840277,
    accounts: ACCOUNTS,
    holdings: HOLDINGS,
    readyToInvest: READY_TO_INVEST,
    payments: PAYMENTS,
  }));

  app.get('/api/wealth/funds', (req, res) => res.json({ requestId: req.requestId, funds: FUNDS }));

  app.get('/api/wealth/orders', (req, res) => res.json({ requestId: req.requestId, orders }));

  app.post('/api/wealth/orders', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const account = ACCOUNTS.find((candidate) => candidate.id === body.accountId);
    const fund = FUNDS.find((candidate) => candidate.isin === body.isin);
    const amountPence = Number(body.amountPence);
    if (!account || !fund || body.side !== 'BUY' || !Number.isInteger(amountPence) || amountPence <= 0) {
      return res.status(400).json({ success: false, code: 'INVALID_ORDER', requestId: req.requestId, error: 'accountId, isin, side BUY and a positive integer amountPence are required.' });
    }
    if (amountPence > account.cashPence) {
      return res.status(422).json({ success: false, code: 'INSUFFICIENT_CASH', requestId: req.requestId, error: `Order exceeds the cash available in ${account.id}.` });
    }

    const disclosureRejection = kidDisclosure.check({ ...body, amountPence }, fund, req.requestId);
    if (disclosureRejection) return res.status(403).json(disclosureRejection);

    const order = {
      orderId: `ORD-${77120 + orders.length}`,
      status: 'Accepted',
      accountId: account.id,
      isin: fund.isin,
      fundName: fund.name,
      amountPence,
      estimatedUnits: Math.floor((amountPence / fund.pricePence) * 100) / 100,
      valuationPoint: '12:00 UK',
      settlement: 'T+3',
      channel: typeof body.channel === 'string' ? body.channel.slice(0, 40) : 'unknown',
    };
    orders.push(order);
    return res.status(201).json({ success: true, requestId: req.requestId, order });
  });

  if (serveWeb) {
    app.use(express.static(WEB_DIST));
    app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(WEB_DIST, 'index.html'), (error) => {
      if (error) res.status(404).send('Web client not built. Run npm run build:web.');
    }));
  }
  return app;
}
