import { createApp } from '../app.js';

export async function startServer(options = {}) {
  const server = createApp({ serveWeb: false, ...options }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body) => {
    const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  return { base, call, close: () => new Promise((resolve) => server.close(resolve)) };
}

export const ORDER = { accountId: 'BIA-20417', isin: 'GB00LW000207', side: 'BUY', amountPence: 2500000, channel: 'test' };
