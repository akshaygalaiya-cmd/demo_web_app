// Synthetic Lloyds Wealth demo data. No real client, account or market data.
export const CLIENT = {
  firstName: 'Daniel',
  lastName: 'Okafor',
  initials: 'DO',
  company: 'Hartwell Engineering Ltd',
  businessId: 'LW-4821-0937',
  relationshipManager: 'Priya Shah',
};

export const ACCOUNTS = [
  { id: 'BIA-20417', name: 'Business Investment Account', kind: 'General investment', valuePence: 64231840, cashPence: 2500000 },
  { id: 'CCR-88102', name: 'Corporate Cash Reserve', kind: 'Instant access · 4.10% AER', valuePence: 31000000, cashPence: 31000000 },
  { id: 'ISA-55219', name: "Director's Stocks & Shares ISA", kind: 'ISA · 2026/27', valuePence: 18674215, cashPence: 0 },
  { id: 'SIPP-73004', name: "Director's SIPP", kind: 'Pension', valuePence: 14545565, cashPence: 0 },
];

export const HOLDINGS = [
  { isin: 'GB00LW000101', name: 'LW UK Equity Income Fund', accountId: 'BIA-20417', valuePence: 21488012, changePct: 3.2 },
  { isin: 'GB00LW000102', name: 'LW Global Bond Fund', accountId: 'BIA-20417', valuePence: 15841055, changePct: 0.8 },
  { isin: 'GB00LW000103', name: 'LW Multi-Asset Balanced Fund', accountId: 'BIA-20417', valuePence: 24402773, changePct: 5.6 },
];

export const FUNDS = [
  { isin: 'GB00LW000207', name: 'LW Sustainable Global Equity Fund', shareClass: 'B Acc', pricePence: 248.15, ocfPct: 0.32, riskIndicator: 5, kidRequired: true, kidVersion: '2026-11' },
  { isin: 'GB00LW000315', name: 'LW Global Technology Trust', shareClass: 'Ord', pricePence: 187.3, ocfPct: 0.68, riskIndicator: 6, kidRequired: true, kidVersion: '2026-10' },
  { isin: 'GB00LW000420', name: 'LW Sterling Liquidity Fund', shareClass: 'Z Inc', pricePence: 100, ocfPct: 0.1, riskIndicator: 1, kidRequired: false, kidVersion: null },
];

export const READY_TO_INVEST = { accountId: 'BIA-20417', isin: 'GB00LW000207', amountPence: 2500000 };

export const PAYMENTS = [
  { id: 'PMT-3391', payee: 'HMRC Corporation Tax', date: '12 Dec 2026', amountPence: -1842000 },
  { id: 'PMT-3388', payee: 'Northgate Steel Supplies', date: '10 Dec 2026', amountPence: -624550 },
  { id: 'PMT-3380', payee: 'Invoice 2219 · Brightwater Utilities', date: '08 Dec 2026', amountPence: 1290000 },
];

export const totalWealthPence = () => ACCOUNTS.reduce((sum, account) => sum + account.valuePence, 0);
