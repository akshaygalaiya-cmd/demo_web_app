#!/usr/bin/env node
// Drives the web client end to end in headless Chrome against an in-process orders API
// and writes screenshots + a parity JSON. Never sends failure reports (?reports=off).
//
//   npm run build:web && npm run qa:web -- --expect failure   # BASE: the planted LWM-ORD-4031
//   npm run build:web && npm run qa:web -- --expect success   # FIX: P1, P2, P4, P5
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { createApp } from '../backend/app.js';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((part) => part.trim().split(/\s+/)));
const expect = args.expect || 'failure';
const outDir = path.resolve(args.out || 'artifacts/web');
const executablePath = process.env.CHROME_PATH || ['/usr/bin/google-chrome', `${process.env.HOME}/.local/bin/google-chrome`, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((candidate) => fs.existsSync(candidate));
fs.mkdirSync(outDir, { recursive: true });

async function startApi(options) {
  const server = createApp(options).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

async function openReview(browser, base, network) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  page.on('response', async (response) => {
    if (response.url().endsWith('/api/wealth/orders') && response.request().method() === 'POST') {
      const body = await response.json().catch(() => ({}));
      network.push({ status: response.status(), code: body.code || (body.success ? 'ACCEPTED' : ''), requestId: body.requestId, sent: response.request().postDataJSON(), token: body.disclosure?.token });
    }
  });
  page.on('request', (request) => { if (request.url().includes('/api/lloyds/wealth/error')) network.push({ report: request.url() }); });
  await page.goto(`${base}/?reports=off`);
  await page.getByTestId('log-on').click();
  await page.getByTestId('review-order').waitFor();
  return page;
}

const shot = (page, name) => page.screenshot({ path: path.join(outDir, `${name}.png`), fullPage: false });
const rows = [];
const record = (id, scenario, pass, evidence) => { rows.push({ id, scenario, result: pass ? 'PASS' : 'FAIL', evidence }); console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${scenario} — ${evidence}`); };

const browser = await chromium.launch({ executablePath, headless: true });
const main = await startApi({});
try {
  const network = [];
  const page = await openReview(browser, main.base, network);
  await shot(page, '01-home');
  record('P5', 'Home / portfolio control', (await page.getByTestId('total-wealth').innerText()) === '£1,284,516.20', 'total wealth £1,284,516.20');
  await page.getByTestId('review-order').click();
  await page.getByTestId('confirm-order').waitFor();
  await shot(page, '02-review-order');
  await page.getByTestId('confirm-order').click();

  if (expect === 'failure') {
    await page.getByTestId('order-error').waitFor({ timeout: 10000 });
    await shot(page, '03-before-failure');
    const ref = await page.getByTestId('order-error-ref').innerText();
    record('P1', 'Confirm order shows the planted failure', ref.startsWith('LWM-ORD-4031'), `${ref} · network ${JSON.stringify(network)}`);
  } else {
    await page.getByTestId('kid-sheet').waitFor({ timeout: 10000 });
    await shot(page, '03-kid-sheet');
    const sheetText = await page.getByTestId('kid-sheet').innerText();
    const disabledUntilTicked = await page.getByTestId('kid-confirm').isDisabled();
    await page.getByTestId('kid-acknowledge').click();
    await page.getByTestId('kid-confirm').click();
    await page.getByTestId('order-placed').waitFor({ timeout: 10000 });
    await shot(page, '04-after-order-placed');
    const statuses = network.map((entry) => entry.status).join(' → ');
    const [first, second] = network;
    const { kidAcknowledgement, ...resubmitted } = second?.sent || {};
    const identical = JSON.stringify(resubmitted) === JSON.stringify(first?.sent) && kidAcknowledgement?.disclosureToken === first?.token && kidAcknowledgement?.kidVersion === '2026-11';
    const copy = ['Before you invest', 'Version 2026-11', 'Risk indicator 5 of 7', 'I have read the Key Information Document', 'Confirm and invest', 'Cancel'].every((text) => sheetText.includes(text));
    record('P1', 'Confirm → KID acknowledgement → order placed', statuses === '403 → 201' && identical && copy && disabledUntilTicked, `${statuses} · ${await page.getByTestId('order-id').innerText()} · identical order + kidAcknowledgement ${identical} · sheet copy ${copy} · confirm disabled until ticked ${disabledUntilTicked}`);

    const cancelNetwork = [];
    const cancelPage = await openReview(browser, main.base, cancelNetwork);
    const before = (await (await fetch(`${main.base}/api/wealth/orders`)).json()).orders.length;
    await cancelPage.getByTestId('review-order').click();
    await cancelPage.getByTestId('confirm-order').click();
    await cancelPage.getByTestId('kid-sheet').waitFor();
    await cancelPage.getByTestId('kid-cancel').click();
    await cancelPage.getByTestId('kid-sheet').waitFor({ state: 'detached' });
    const afterCount = (await (await fetch(`${main.base}/api/wealth/orders`)).json()).orders.length;
    const noError = (await cancelPage.getByTestId('order-error').count()) === 0;
    record('P2', 'Cancel at the KID step places nothing', before === afterCount && noError && cancelNetwork.length === 1, `orders ${before} → ${afterCount}, requests ${cancelNetwork.map((e) => e.status).join(',')}`);

    const shortLived = await startApi({ disclosureTtlSeconds: 1 });
    try {
      const expiredNetwork = [];
      const expiredPage = await openReview(browser, shortLived.base, expiredNetwork);
      await expiredPage.getByTestId('review-order').click();
      await expiredPage.getByTestId('confirm-order').click();
      await expiredPage.getByTestId('kid-sheet').waitFor();
      await expiredPage.waitForTimeout(1600);
      await expiredPage.getByTestId('kid-acknowledge').click();
      await expiredPage.getByTestId('kid-confirm').click();
      await expiredPage.getByTestId('kid-error').waitFor({ timeout: 10000 });
      await shot(expiredPage, '05-expired-token-inline');
      const inlineOnly = (await expiredPage.getByTestId('order-error').count()) === 0;
      const unticked = !(await expiredPage.getByTestId('kid-acknowledge').isChecked());
      const freshToken = expiredNetwork[1]?.token && expiredNetwork[1].token !== expiredNetwork[0]?.token;
      const noReport = !expiredNetwork.some((entry) => entry.report);
      record('P4', 'Expired disclosure token stays inline (not a platform failure)', inlineOnly && unticked && freshToken && noReport, `${expiredNetwork.map((e) => `${e.status} ${e.code}`).join(' → ')} · unticked ${unticked} · fresh token ${Boolean(freshToken)} · no report ${noReport}`);
    } finally {
      shortLived.server.close();
    }
  }
} finally {
  await browser.close();
  main.server.close();
}
fs.writeFileSync(path.join(outDir, 'qa-web.json'), JSON.stringify({ expect, rows }, null, 2));
process.exit(rows.every((row) => row.result === 'PASS') ? 0 : 1);
