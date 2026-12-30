import { useEffect, useMemo, useState } from 'react';
import { acknowledgeKid, placeOrder } from './orders.js';
import { reportFailure, reporterConfig, APP_VERSION } from './reporter.js';
import { gbp, units } from './format.js';

const TABS = [
  { id: 'home', label: 'Home', icon: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z' },
  { id: 'invest', label: 'Invest', icon: 'M4 19h16M6 16l4-5 3 3 5-7' },
  { id: 'payments', label: 'Payments', icon: 'M3 7h18v10H3zM3 11h18' },
  { id: 'more', label: 'More', icon: 'M5 12h.01M12 12h.01M19 12h.01' },
];

function Icon({ d, size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
  );
}

function Wordmark({ light = true }) {
  return (
    <div className={`wordmark ${light ? 'light' : ''}`}>
      <span className="horse" aria-hidden="true">◆</span>
      <span><b>Lloyds</b><small>WEALTH</small></span>
    </div>
  );
}

function LogOn({ client, onLogOn }) {
  return (
    <div className="logon">
      <div className="logon-hero">
        <Wordmark />
        <h1>Your business wealth, in one place.</h1>
        <p>Investments, cash reserves and pensions for your company and its directors.</p>
      </div>
      <div className="logon-panel">
        <h2>Welcome back</h2>
        <div className="card identity">
          <span className="avatar">{client?.initials || '··'}</span>
          <div><b>{client?.company || 'Loading…'}</b><small>Business ID {client?.businessId || ''}</small></div>
        </div>
        <button className="btn primary" data-testid="log-on" disabled={!client} onClick={onLogOn}>Log on</button>
        <p className="fineprint">Demo app · synthetic data · not affiliated with Lloyds Banking Group</p>
      </div>
    </div>
  );
}

function Header({ portfolio }) {
  return (
    <header className="app-header">
      <div className="bar"><Wordmark /><span className="avatar small">{portfolio.client.initials}</span></div>
      <p className="greeting">Good morning, {portfolio.client.firstName}</p>
      <p className="company">{portfolio.client.company}</p>
    </header>
  );
}

function Home({ portfolio, funds, onReview }) {
  const ready = portfolio.readyToInvest;
  const fund = funds.find((candidate) => candidate.isin === ready.isin);
  const account = portfolio.accounts.find((candidate) => candidate.id === ready.accountId);
  return (
    <>
      <Header portfolio={portfolio} />
      <section className="content">
        <div className="card total">
          <small>Total wealth</small>
          <b data-testid="total-wealth">{gbp(portfolio.totalWealthPence)}</b>
          <span className="up">▲ {gbp(portfolio.monthChangePence)} (1.45%) this month</span>
        </div>
        <div className="card ready">
          <div className="ready-head"><span className="badge">Ready to invest</span><span className="muted">{account?.id}</span></div>
          <b>{gbp(ready.amountPence)} cash ready to invest</b>
          <p className="muted">{account?.name} · {fund?.name}</p>
          <button className="btn primary" data-testid="review-order" onClick={onReview}>Review order</button>
        </div>
        <h3 className="section-title">Your accounts</h3>
        <div className="card list">
          {portfolio.accounts.map((item) => (
            <div className="row" key={item.id} data-testid={`account-${item.id}`}>
              <div><b>{item.name}</b><small>{item.id} · {item.kind}</small></div>
              <span className="amount">{gbp(item.valuePence)}</span>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function Invest({ portfolio, funds }) {
  return (
    <section className="content plain">
      <h2 className="page-title">Invest</h2>
      <p className="muted">Business Investment Account · BIA-20417</p>
      <h3 className="section-title">Holdings</h3>
      <div className="card list">
        {portfolio.holdings.map((item) => (
          <div className="row" key={item.isin}>
            <div><b>{item.name}</b><small>{item.isin}</small></div>
            <div className="right"><span className="amount">{gbp(item.valuePence)}</span><small className="up">+{item.changePct.toFixed(1)}%</small></div>
          </div>
        ))}
      </div>
      <h3 className="section-title">Explore funds</h3>
      <div className="card list">
        {funds.map((item) => (
          <div className="row" key={item.isin}>
            <div><b>{item.name}</b><small>{item.shareClass} · Risk {item.riskIndicator} of 7 · OCF {item.ocfPct.toFixed(2)}%</small></div>
            <span className="amount">{item.pricePence.toFixed(2)}p</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Payments({ portfolio, onToast }) {
  return (
    <section className="content plain">
      <h2 className="page-title">Payments</h2>
      <p className="muted">Corporate Cash Reserve · CCR-88102</p>
      <button className="btn secondary" onClick={() => onToast('Payments are not part of this demo')}>Make a payment</button>
      <h3 className="section-title">Recent</h3>
      <div className="card list">
        {portfolio.payments.map((item) => (
          <div className="row" key={item.id}>
            <div><b>{item.payee}</b><small>{item.date}</small></div>
            <span className={`amount ${item.amountPence > 0 ? 'up' : ''}`}>{gbp(item.amountPence)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function More({ portfolio, reportsEnabled, onLogOff }) {
  return (
    <section className="content plain">
      <h2 className="page-title">More</h2>
      <div className="card identity">
        <span className="avatar">{portfolio.client.initials}</span>
        <div><b>{portfolio.client.firstName} {portfolio.client.lastName}</b><small>{portfolio.client.company}</small></div>
      </div>
      <div className="card list">
        <div className="row"><div><b>Relationship manager</b><small>{portfolio.client.relationshipManager}</small></div></div>
        <div className="row"><div><b>Failure reports</b><small>{reportsEnabled ? 'Sent to the alert bridge' : 'Local mode (not sent)'}</small></div></div>
        <div className="row"><div><b>App version</b><small>{APP_VERSION} (web)</small></div></div>
      </div>
      <button className="btn secondary" data-testid="log-off" onClick={onLogOff}>Log off</button>
    </section>
  );
}

function ReviewOrder({ portfolio, funds, state, inert, onConfirm, onBack, onDismiss }) {
  const ready = portfolio.readyToInvest;
  const fund = funds.find((candidate) => candidate.isin === ready.isin);
  const account = portfolio.accounts.find((candidate) => candidate.id === ready.accountId);
  const estimate = Math.floor((ready.amountPence / fund.pricePence) * 100) / 100;
  return (
    <div className="screen" inert={inert ? '' : undefined}>
      <div className="nav"><button className="back" data-testid="back" onClick={onBack}>‹ Home</button><b>Review order</b><span /></div>
      <section className="content plain">
        <div className="card fund">
          <small>You're buying</small>
          <b>{fund.name}</b>
          <span className="muted">{fund.shareClass} · {fund.isin}</span>
          <div className="pills"><span className="pill">Risk {fund.riskIndicator} of 7</span><span className="pill">OCF {fund.ocfPct.toFixed(2)}%</span></div>
        </div>
        <div className="card list kv">
          <div className="row"><span>From</span><b>{account.name} ({account.id})</b></div>
          <div className="row"><span>Amount</span><b data-testid="order-amount">{gbp(ready.amountPence)}</b></div>
          <div className="row"><span>Indicative price</span><b>{fund.pricePence.toFixed(2)}p</b></div>
          <div className="row"><span>Estimated units</span><b>{units(estimate)}</b></div>
          <div className="row"><span>Dealing charge</span><b>£0.00</b></div>
          <div className="row"><span>Settlement</span><b>T+3</b></div>
        </div>
        <p className="fineprint left">Orders are forward priced at the 12:00 UK valuation point. The value of investments can fall as well as rise.</p>
        {state.error && (
          <div className="card error" role="alert" data-testid="order-error">
            <b>We couldn't place your order</b>
            <p>Please try again later or contact your relationship manager.</p>
            <code data-testid="order-error-ref">{state.error.reference}</code>
            {state.incident && <small className="muted" data-testid="incident-ref">Incident {state.incident}</small>}
            <div className="actions"><button className="btn secondary" onClick={onConfirm}>Retry</button><button className="btn link" onClick={onDismiss}>Dismiss</button></div>
          </div>
        )}
        {state.invalid && <p className="inline-error" data-testid="order-invalid">{state.invalid}</p>}
        <button className="btn primary" data-testid="confirm-order" disabled={state.busy} onClick={onConfirm}>{state.busy ? 'Placing order…' : 'Confirm order'}</button>
        <button className="btn link" onClick={onBack}>Cancel</button>
      </section>
    </div>
  );
}

function KidSheet({ kid, onAcknowledge, onConfirm, onCancel }) {
  const { disclosure } = kid;
  return (
    <div className="sheet-backdrop">
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="kid-title" data-testid="kid-sheet">
        <h2 id="kid-title">Before you invest</h2>
        <p>Please read the Key Information Document for {disclosure.fundName} before you place this order.</p>
        <div className="card doc">
          <span className="doc-icon" aria-hidden="true">📄</span>
          <div><b data-testid="kid-document">{disclosure.documentTitle}</b><small data-testid="kid-version">Version {disclosure.kidVersion}</small></div>
        </div>
        <p className="muted">Risk indicator {disclosure.riskIndicator} of 7 · {disclosure.costsSummary}</p>
        <label className="check">
          <input type="checkbox" data-testid="kid-acknowledge" checked={kid.acknowledged} disabled={kid.busy} onChange={(event) => onAcknowledge(event.target.checked)} />
          <span>I have read the Key Information Document</span>
        </label>
        {kid.error && <p className="inline-error" role="alert" data-testid="kid-error">This document has been updated or has expired. Please review it again.</p>}
        <button className="btn primary" data-testid="kid-confirm" disabled={!kid.acknowledged || kid.busy} onClick={onConfirm}>{kid.busy ? 'Placing order…' : 'Confirm and invest'}</button>
        <button className="btn link" data-testid="kid-cancel" disabled={kid.busy} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function OrderPlaced({ order, onDone }) {
  return (
    <div className="screen placed" data-testid="order-placed">
      <div className="tick">✓</div>
      <h2>Order placed</h2>
      <p className="muted">{order.fundName}</p>
      <div className="card list kv">
        <div className="row"><span>Order</span><b data-testid="order-id">{order.orderId}</b></div>
        <div className="row"><span>Amount</span><b>{gbp(order.amountPence)}</b></div>
        <div className="row"><span>Estimated units</span><b>{units(order.estimatedUnits)}</b></div>
        <div className="row"><span>Settlement</span><b>{order.settlement}</b></div>
      </div>
      <button className="btn primary" data-testid="done" onClick={onDone}>Done</button>
    </div>
  );
}

export default function App() {
  const [portfolio, setPortfolio] = useState(null);
  const [funds, setFunds] = useState([]);
  const [loggedOn, setLoggedOn] = useState(false);
  const [tab, setTab] = useState('home');
  const [route, setRoute] = useState('tabs');
  const [orderState, setOrderState] = useState({ busy: false });
  const [kid, setKid] = useState(null);
  const [placed, setPlaced] = useState(null);
  const [toast, setToast] = useState('');
  const config = useMemo(() => reporterConfig({ env: import.meta.env, storage: window.localStorage, search: window.location.search }), []);

  useEffect(() => {
    Promise.all([fetch('/api/wealth/portfolio').then((r) => r.json()), fetch('/api/wealth/funds').then((r) => r.json())])
      .then(([portfolioBody, fundsBody]) => { setPortfolio(portfolioBody); setFunds(fundsBody.funds); })
      .catch(() => setToast('Orders API unreachable'));
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  const orderPlaced = (accepted) => {
    setPlaced(accepted);
    setOrderState({ busy: false });
    setRoute('placed');
  };

  const orderFailed = async (error, order) => {
    if (error.kind === 'invalid') { setOrderState({ busy: false, invalid: error.message }); return; }
    if (error.kind === 'unavailable') { setOrderState({ busy: false }); setToast('No connection. Try again.'); return; }
    console.error('[lloyds-wealth] order rejected', error.backendCode, error.backendRequestId);
    setOrderState({ busy: false, error });
    const result = await reportFailure(error, order, { config, userAgent: navigator.userAgent });
    if (result.reference) setOrderState((current) => ({ ...current, incident: result.reference }));
  };

  const confirm = async () => {
    const order = portfolio.readyToInvest;
    setOrderState({ busy: true });
    try {
      orderPlaced(await placeOrder(order));
    } catch (error) {
      if (error.kind === 'disclosure') {
        setOrderState({ busy: false });
        setKid({ order, disclosure: error.disclosure, acknowledged: false, error: false, busy: false });
        return;
      }
      await orderFailed(error, order);
    }
  };

  const confirmKid = async () => {
    const { order, disclosure } = kid;
    setKid((current) => ({ ...current, busy: true }));
    try {
      const accepted = await placeOrder(acknowledgeKid(order, disclosure));
      setKid(null);
      orderPlaced(accepted);
    } catch (error) {
      if (error.kind === 'disclosure') {
        setKid({ order, disclosure: error.disclosure, acknowledged: false, error: true, busy: false });
        return;
      }
      if (error.kind === 'unavailable') { setKid((current) => ({ ...current, busy: false })); setToast('No connection. Try again.'); return; }
      setKid(null);
      await orderFailed(error, order);
    }
  };

  let body;
  if (!loggedOn || !portfolio) {
    body = <LogOn client={portfolio?.client} onLogOn={() => setLoggedOn(true)} />;
  } else if (route === 'review') {
    body = (
      <>
        <ReviewOrder portfolio={portfolio} funds={funds} state={orderState} inert={Boolean(kid)} onConfirm={confirm} onBack={() => { setRoute('tabs'); setOrderState({ busy: false }); }} onDismiss={() => setOrderState({ busy: false })} />
        {kid && <KidSheet kid={kid} onAcknowledge={(acknowledged) => setKid((current) => ({ ...current, acknowledged }))} onConfirm={confirmKid} onCancel={() => setKid(null)} />}
      </>
    );
  } else if (route === 'placed') {
    body = <OrderPlaced order={placed} onDone={() => { setRoute('tabs'); setTab('home'); }} />;
  } else {
    body = (
      <>
        <main className="tab-body">
          {tab === 'home' && <Home portfolio={portfolio} funds={funds} onReview={() => setRoute('review')} />}
          {tab === 'invest' && <Invest portfolio={portfolio} funds={funds} />}
          {tab === 'payments' && <Payments portfolio={portfolio} onToast={setToast} />}
          {tab === 'more' && <More portfolio={portfolio} reportsEnabled={config.enabled} onLogOff={() => { setLoggedOn(false); setTab('home'); }} />}
        </main>
        <nav className="tabbar">
          {TABS.map((item) => (
            <button key={item.id} className={tab === item.id ? 'active' : ''} data-testid={`tab-${item.id}`} onClick={() => setTab(item.id)}>
              <Icon d={item.icon} /><span>{item.label}</span>
            </button>
          ))}
        </nav>
      </>
    );
  }

  return (
    <div className="app">
      {body}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
