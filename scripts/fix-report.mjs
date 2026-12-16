#!/usr/bin/env node
// Renders the self-contained HTML fix report (screenshots embedded) from a JSON summary.
//   npm run report -- --input artifacts/fix-report.json --out fix-report.html
// Input schema: docs/fix-report.example.json. Screenshot paths resolve relative to the input file.
import fs from 'node:fs';
import path from 'node:path';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > -1 ? process.argv[i + 1] : fallback; };
const inputPath = path.resolve(arg('input', 'docs/fix-report.example.json'));
const outPath = path.resolve(arg('out', 'fix-report.html'));
const data = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
const SURFACES = ['web', 'android', 'ios'];
const LABELS = { web: 'Web', android: 'Android', ios: 'iOS' };

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pill = (result) => `<span class="pill ${esc(String(result || 'n/a').toLowerCase())}">${esc(result || 'N/A')}</span>`;
const image = (file) => {
  if (!file) return '<span class="missing">No screenshot</span>';
  const resolved = path.resolve(path.dirname(inputPath), file);
  if (!fs.existsSync(resolved)) return `<span class="missing">Missing ${esc(path.basename(file))}</span>`;
  const mime = resolved.endsWith('.jpg') || resolved.endsWith('.jpeg') ? 'image/jpeg' : 'image/png';
  return `<img src="data:${mime};base64,${fs.readFileSync(resolved).toString('base64')}" alt="">`;
};
const flowLine = (y, label, color, step) => `
  <text x="0" y="${y + 16}" font-weight="700" fill="${color}">${label}</text>
  <rect x="80" y="${y}" width="110" height="26" rx="6" fill="#1d1d1b"/><text x="135" y="${y + 18}" fill="#fff" text-anchor="middle">App</text>
  <line x1="190" y1="${y + 13}" x2="370" y2="${y + 13}" stroke="#8a8a8a"/><text x="280" y="${y + 8}" fill="#5f6b66" text-anchor="middle" font-size="11">${esc(step.request)}</text>
  <rect x="370" y="${y}" width="130" height="26" rx="6" fill="#006a4d"/><text x="435" y="${y + 18}" fill="#fff" text-anchor="middle">Orders API</text>
  <line x1="500" y1="${y + 13}" x2="660" y2="${y + 13}" stroke="${color}"/><text x="580" y="${y + 8}" fill="${color}" text-anchor="middle" font-size="11">${esc(step.response)}</text>
  <text x="670" y="${y + 18}" fill="${color}">${esc(step.outcome)}</text>`;

const parityRows = (data.parity || []).map((row) => `
  <tr><td><b>${esc(row.id)}</b> ${esc(row.scenario)}</td><td class="mono">${esc(row.backend)}</td>
  ${SURFACES.map((s) => `<td>${pill(row.before?.[s])} <span class="arrow">→</span> ${pill(row.after?.[s])}</td>`).join('')}</tr>`).join('');

const surfaces = (data.surfaces || []).map((s) => `
  <section class="surface">
    <header><div><h3>${esc(LABELS[s.id] || s.id)}</h3><p class="muted">${esc(s.stack)} · ${esc(s.device)}</p></div>
      <div class="right">${s.pr ? `<a href="${esc(s.pr)}">Pull request</a>` : ''}<p class="muted">BASE <code>${esc(s.base)}</code> → FIX <code>${esc(s.fix)}</code></p>
      <p class="muted">${esc(s.tests || '')}</p></div></header>
    <div class="shots">
      <figure class="before"><div class="phone">${image(s.shots?.before)}</div><figcaption>Before (BASE)</figcaption></figure>
      <figure class="confirm"><div class="phone">${image(s.shots?.verification)}</div><figcaption>KID step (FIX)</figcaption></figure>
      <figure class="after"><div class="phone">${image(s.shots?.after)}</div><figcaption>After (FIX)</figcaption></figure>
    </div></section>`).join('');

const html = `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(data.title)}</title>
<style>
:root{--brand:#006a4d;--deep:#024731;--accent:#11b67a;--ink:#1d1d1b;--soft:#5f6b66;--line:#e3e8e5;--bg:#f3f5f4;--card:#fff;--pass:#11b67a;--fail:#c8102e;--blocked:#8a8a8a}
*{box-sizing:border-box;margin:0;padding:0}body{font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;background:var(--bg);color:var(--ink)}
.wrap{max-width:1100px;margin:0 auto;padding:32px 24px 56px}a{color:var(--brand);font-weight:700;text-decoration:none}
.top{background:linear-gradient(135deg,var(--deep),var(--brand));color:#fff}.top .wrap{padding:28px 24px;display:flex;gap:18px;align-items:center}
.logo{width:46px;height:46px;border-radius:12px;background:var(--accent);display:grid;place-items:center;font-weight:800;flex:none}
.top h1{font-size:24px}.top p{opacity:.85;font-size:14px}.verdict{margin-left:auto;padding:8px 16px;font-weight:700;border-radius:999px;white-space:nowrap;background:#fff}
.verdict.ok{color:var(--brand)}.verdict.ko{color:var(--fail)}
.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:24px}.metric{background:var(--card);padding:18px 20px;border-radius:14px;border-top:4px solid var(--accent)}
.metric b{display:block;font-size:26px}.metric span{color:var(--soft);font-size:13px}
h2{font-size:18px;margin:28px 0 12px}.card{background:var(--card);padding:20px 22px;border-radius:14px}.muted{color:var(--soft);font-size:13px}
.rca p{margin-bottom:12px}.flow{width:100%;height:auto;display:block;margin-top:6px}
table{width:100%;border-collapse:collapse;background:var(--card);border-radius:14px;overflow:hidden}th,td{padding:12px 14px;text-align:left;border-bottom:1px solid var(--line);font-size:14px}
th{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--soft)}.mono,code{font-family:ui-monospace,Menlo,monospace;font-size:12px}
.pill{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;color:#fff;background:var(--blocked)}.pill.pass{background:var(--pass)}.pill.fail{background:var(--fail)}.arrow{color:var(--soft)}
.surface{background:var(--card);padding:20px 22px;margin-bottom:16px;border-radius:14px}.surface header{display:flex;justify-content:space-between;gap:16px;margin-bottom:16px}
.surface h3{font-size:18px}.right{text-align:right}.shots{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
figure{text-align:center}.phone{border:8px solid #1d1d1b;border-radius:28px;overflow:hidden;background:#1d1d1b;aspect-ratio:9/19.5;display:flex;align-items:center;justify-content:center}
.phone img{width:100%;height:100%;object-fit:cover;object-position:top}.missing{color:#bbb;font-weight:700}
figure.before .phone{border-color:var(--fail)}figure.after .phone{border-color:var(--pass)}figcaption{margin-top:8px;font-weight:700;font-size:13px}
ul{padding-left:20px}li{margin-bottom:6px}footer{color:var(--soft);font-size:12px;margin-top:32px}
@media (max-width:760px){.metrics{grid-template-columns:repeat(2,1fr)}.shots{grid-template-columns:1fr}.top .wrap{flex-wrap:wrap}.verdict{margin-left:0}table{display:block;overflow-x:auto}}
</style></head><body>
<div class="top"><div class="wrap"><div class="logo">LW</div>
  <div><h1>${esc(data.title)}</h1><p>${esc(data.subtitle)}</p></div>
  <span class="verdict ${data.verdict?.ok ? 'ok' : 'ko'}">${esc(data.verdict?.label)}</span></div></div>
<main class="wrap">
  <div class="metrics">${(data.metrics || []).map((m) => `<div class="metric"><b>${esc(m.value)}</b><span>${esc(m.label)}</span></div>`).join('')}</div>
  <h2>Root cause</h2>
  <section class="card rca">${(data.rootCause || []).map((p) => `<p>${esc(p)}</p>`).join('')}
    <svg class="flow" viewBox="0 0 960 100" role="img" aria-label="Before and after"><g font-family="-apple-system,Arial" font-size="13">
    ${flowLine(6, 'BEFORE', '#c8102e', data.diagram.before)}${flowLine(66, 'AFTER', '#006a4d', data.diagram.after)}</g></svg></section>
  <h2>Parity by scenario · before → after</h2>
  <table><thead><tr><th>Scenario</th><th>Backend <code>${esc(data.backend?.sha)}</code></th>${SURFACES.map((s) => {
    const surface = (data.surfaces || []).find((x) => x.id === s);
    return `<th>${LABELS[s]} <code>${esc(surface?.base)}</code> → <code>${esc(surface?.fix)}</code></th>`;
  }).join('')}</tr></thead><tbody>${parityRows}</tbody></table>
  <h2>Before and after per surface</h2>${surfaces}
  <h2>Open items</h2><section class="card"><ul>${(data.openItems || []).map((item) => `<li>${esc(item)}</li>`).join('') || '<li>None.</li>'}</ul></section>
  <footer>Lloyds Wealth demonstration environment · synthetic data · not affiliated with Lloyds Banking Group. ${esc(data.footer || '')}</footer>
</main></body></html>`;
fs.writeFileSync(outPath, html);
console.log(`Wrote ${outPath} (${Math.round(html.length / 1024)} KB)`);
