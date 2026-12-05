import { useQuery } from '@tanstack/react-query';
import { setCacheOwner } from './notebook/cache';
import { useEffect, useState, useRef } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  BookOpen,
  Users,
  Plus,
  ReceiptText,
  FileDown,
  LogOut,
  Search,
  Scissors,
  ArrowUpRight,
  CalendarDays,
  Info,
  Clock3,
  Wallet,
} from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button, Field, ErrorBox } from './components/ui';
import { cleanNativeShareCache } from './native';
import * as api from './notebook/repository';
import { CustomerDetail, CustomerPicker } from './notebook/Customers';
import type { Customer } from './notebook/model';
import { money } from './notebook/model';
import Expenses from './notebook/Expenses';
import NewOrder from './notebook/NewOrder';
import Billing from './notebook/Billing';
import Reports from './notebook/Reports';
import { AccessBoundary, privateAdminRoute } from './notebook/Admin';
const navigation = [
  { name: 'Dashboard', icon: BookOpen },
  { name: 'Customers', icon: Users },
  { name: 'New Order', icon: Plus },
  { name: 'Create Bill', icon: ReceiptText },
  { name: 'Expenses', icon: Wallet },
  { name: 'Reports', icon: FileDown },
] as const;
type Page = (typeof navigation)[number]['name'];
function route() {
  let hash = '';
  try {
    hash = decodeURIComponent(location.hash.slice(1));
  } catch {
    /* Invalid bookmarks fall back to dashboard. */
  }
  const [requested, id] = hash.split('/');
  const aliases: Record<string, Page> = {
    Measurements: 'Customers',
    'Scan Bills': 'Customers',
    Tailors: 'Customers',
    Settings: 'Reports',
    'Design Studio': 'New Order',
  };
  return {
    page: (navigation.some((p) => p.name === requested)
      ? requested
      : aliases[requested] || 'Dashboard') as Page,
    id: requested === 'Customers' && /^[a-f0-9-]{36}$/i.test(id || '') ? id : undefined,
  };
}
export type AppUpdates = {
  needRefresh: boolean;
  updateServiceWorker: (reloadPage?: boolean) => Promise<void>;
};
export default function App() {
  // Register outside Workspace: login, paused and admin screens must detect new builds too.
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  const updates = { needRefresh, updateServiceWorker };
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const check = () => {
      void navigator.serviceWorker
        .getRegistration()
        .then((r) => r?.update())
        .catch(() => {});
    };
    const timer = window.setInterval(check, 5 * 60 * 1000);
    window.addEventListener('focus', check);
    window.addEventListener('online', check);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', check);
      window.removeEventListener('online', check);
    };
  }, []);
  const [session, setSession] = useState<Session | null>(null),
    [authReady, setAuthReady] = useState(!api.configured),
    [authError, setAuthError] = useState('');
  useEffect(() => {
    void cleanNativeShareCache();
    if (!api.supabase) return;
    let live = true;
    api.supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (live) {
          setCacheOwner(data.session?.user.id || null);
          setSession(data.session);
          setAuthReady(true);
          if (error) setAuthError(error.message);
        }
      })
      .catch(() => {
        if (live) {
          setAuthReady(true);
          setAuthError('Sign-in could not be checked. Please retry.');
        }
      });
    const { data } = api.supabase.auth.onAuthStateChange((_, s) => {
      setCacheOwner(s?.user.id || null);
      setSession(s);
      setAuthReady(true);
    });
    return () => {
      live = false;
      data.subscription.unsubscribe();
    };
  }, []);
  if (!authReady)
    return (
      <div className="nb-login">
        <p>Opening your shop…</p>
      </div>
    );
  if (api.configured && !session) return <Login error={authError} />;
  if (session)
    return (
      <AccessBoundary key={session.user.id} updates={updates}>
        <Workspace signedIn updates={updates} />
      </AccessBoundary>
    );
  return <Workspace key="setup" signedIn={false} updates={updates} />;
}
function Login({ error: initial }: { error: string }) {
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(initial);
  return (
    <div className="nb-login">
      <form
        className="nb-panel nb-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            const { error } = await api.client().auth.signInWithPassword({ email, password });
            if (error) throw error;
          } catch {
            setError(
              'Could not sign in. Check your email and password, or contact the shop owner.',
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <span className="nb-login-mark">
          <img src="/vastra-wordmark.svg" alt="Vastra" />
        </span>
        <span className="nb-eyebrow">
          {privateAdminRoute() ? 'RESTRICTED ACCESS' : 'VASTRA · SHOP SIGN IN'}
        </span>
        <h1>
          {privateAdminRoute() ? 'Administrator sign-in' : 'Welcome to Vastra'}
          <span className="nb-brand-dot">.</span>
        </h1>
        <p>
          {privateAdminRoute()
            ? 'Sign in with your administrator account.'
            : 'Sign in to see your customers, orders and bills.'}
        </p>
        <ErrorBox error={error} />
        <Field label="Email">
          <input
            required
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Password">
          <input
            required
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <Button type="submit" loading={busy}>
          Sign in
        </Button>
        <small className="vastra-credit">
          Designed by <b>KotaLabs</b>
        </small>
        <p>Need an account or forgot your password? Ask the shop owner.</p>
      </form>
    </div>
  );
}
function Workspace({ signedIn, updates }: { signedIn: boolean; updates: AppUpdates }) {
  const [current, setCurrent] = useState(route),
    [selected, setSelected] = useState<Customer>(),
    [error, setError] = useState(''),
    [online, setOnline] = useState(navigator.onLine),
    [orderSeed, setOrderSeed] = useState<Customer>(),
    [billSeed, setBillSeed] = useState<Customer>(),
    [orderKey, setOrderKey] = useState(0),
    [billKey, setBillKey] = useState(0),
    [sectionKey, setSectionKey] = useState(0);
  const orderReset = useRef<{ reset: () => boolean } | null>(null);
  const expenseReset = useRef<{ reset: () => boolean } | null>(null);
  const billReset = useRef<{ reset: () => boolean } | null>(null);
  const { needRefresh, updateServiceWorker } = updates;
  useEffect(() => {
    const change = () => {
        setCurrent(route());
        setError('');
        window.scrollTo(0, 0);
      },
      connection = () => setOnline(navigator.onLine);
    window.addEventListener('hashchange', change);
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    return () => {
      window.removeEventListener('hashchange', change);
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
    };
  }, []);
  const customerQuery = useQuery({
    ...api.customerOptions(current.id || ''),
    enabled: signedIn && !!current.id && current.page === 'Customers',
  });
  useEffect(() => {
    setSelected(customerQuery.data);
    if (customerQuery.error) setError(customerQuery.error.message);
  }, [current.id, customerQuery.data, customerQuery.error]);
  function go(page: Page, id?: string) {
    location.hash = encodeURIComponent(page) + (id ? '/' + id : '');
    setCurrent({ page, id });
    setError('');
    window.scrollTo(0, 0);
  }
  function openSection(page: Page) {
    // Switching sections keeps drafts. Tapping the current section starts it over.
    if (page === current.page) {
      // A photo dialog may have its own upload/preparation in progress.
      if (document.querySelector('main [role="dialog"] .spin')) return;
      if (page === 'Expenses') {
        if (!expenseReset.current?.reset()) return;
      } else if (page === 'Create Bill') {
        if (!billReset.current?.reset()) return;
      } else if (page === 'New Order') {
        if (!orderReset.current?.reset()) return;
      } else {
        const form = document.querySelector(
          'main [role="dialog"] input, main [role="dialog"] textarea',
        );
        if (form && !confirm('Return to the start of this section? Unsaved changes will be lost.'))
          return;
        setSectionKey((k) => k + 1);
      }
    }
    go(page);
  }
  function startOrder(c?: Customer) {
    if (c && !confirm(`Start an order for ${c.name}? Any unfinished order draft will be replaced.`))
      return;
    setOrderSeed(c);
    setOrderKey((k) => k + 1);
    go('New Order');
  }
  function startBill(c?: Customer) {
    if (c && !confirm(`Create a bill for ${c.name}? Any unfinished bill draft will be replaced.`))
      return;
    setBillSeed(c);
    setBillKey((k) => k + 1);
    go('Create Bill');
  }
  return (
    <div className="notebook">
      <header className="nb-header">
        <a
          href="#Dashboard"
          aria-label="Vastra dashboard"
          onClick={(e) => {
            e.preventDefault();
            openSection('Dashboard');
          }}
        >
          <img className="vastra-header-logo" src="/vastra-wordmark.svg" alt="Vastra" />
          <span className="vastra-header-caption">Your shop, in one place</span>
        </a>
        {signedIn && (
          <Button
            variant="secondary"
            onClick={async () => {
              if (!confirm('Sign out? Unsaved notes, drawings and forms will be discarded.'))
                return;
              const result = await api.client().auth.signOut();
              if (result.error) setError('Could not sign out. Please retry.');
            }}
          >
            <LogOut size={18} />
            Sign out
          </Button>
        )}
      </header>
      <nav className="nb-nav" aria-label="Main navigation">
        {navigation.map((p) => (
          <button
            key={p.name}
            aria-current={current.page === p.name ? 'page' : undefined}
            onClick={() => openSection(p.name)}
          >
            <p.icon size={21} />
            <span>{p.name}</span>
          </button>
        ))}
      </nav>
      <main className="nb-content">
        {(!api.configured || !api.photoServiceReady) && (
          <div className="nb-setup-notice" role="status">
            <Info size={21} aria-hidden="true" />
            <div>
              <strong>Let’s get your shop connected</strong>
              <p>
                {!api.configured ? 'Sign-in and records need setup. ' : ''}
                {!api.photoServiceReady ? 'Private photo storage needs setup. ' : ''}
                Your administrator needs to finish connecting these before you can save real shop
                records. No sample data is shown.
              </p>
            </div>
          </div>
        )}
        {!online && (
          <div className="nb-notice" role="status">
            You are offline. Keep this screen open. Saving records and opening private photos
            require a connection.
          </div>
        )}
        {needRefresh && (
          <div className="nb-notice">
            An update is available. Save your records and download temporary drawings first.{' '}
            <Button
              variant="secondary"
              onClick={() => {
                if (
                  confirm('Reload the app? Unsaved work and temporary designs will be discarded.')
                )
                  void updateServiceWorker(true);
              }}
            >
              Update app
            </Button>
          </div>
        )}
        <ErrorBox error={error} />
        {current.page === 'Dashboard' && (
          <Dashboard
            key={sectionKey}
            open={(c) => go('Customers', c.id)}
            newOrder={() => go('New Order')}
            newBill={() => go('Create Bill')}
            reports={() => go('Reports')}
            customers={() => go('Customers')}
          />
        )}{' '}
        {current.page === 'Customers' &&
          (current.id ? (
            selected ? (
              <CustomerDetail
                key={selected.id}
                customer={selected}
                onBack={() => go('Customers')}
                onChange={(c) => {
                  setSelected(c);
                  if (c.id !== current.id) go('Customers', c.id);
                }}
                onOrder={startOrder}
                onBill={startBill}
              />
            ) : (
              !error && <p>Opening customer…</p>
            )
          ) : (
            <>
              <div className="nb-page-intro nb-heading">
                <span className="nb-page-icon">
                  <Users size={27} />
                </span>
                <div>
                  <span className="nb-eyebrow">YOUR CUSTOMER BOOK</span>
                  <h1>Customers</h1>
                  <p>Find a customer, view photos or check past orders.</p>
                </div>
              </div>
              <section className="nb-panel">
                <CustomerPicker key={sectionKey} onPick={(c) => go('Customers', c.id)} />
              </section>
            </>
          ))}
        <div hidden={current.page !== 'New Order'}>
          <NewOrder
            resetRef={orderReset}
            key={orderKey}
            initial={orderSeed}
            active={current.page === 'New Order'}
            onFresh={() => startOrder()}
          />
        </div>
        <div hidden={current.page !== 'Create Bill'}>
          <Billing
            resetRef={billReset}
            key={billKey}
            initial={billSeed}
            active={current.page === 'Create Bill'}
            onFresh={() => startBill()}
          />
        </div>
        <div hidden={current.page !== 'Expenses'}>
          <Expenses resetRef={expenseReset} active={current.page === 'Expenses'} />
        </div>
        {current.page === 'Reports' && <Reports key={sectionKey} />}
      </main>
      <footer className="nb-footer">
        <span>Vastra · Made for your daily work</span>
        <span className="vastra-credit">
          Designed by <b>KotaLabs</b>
        </span>
      </footer>
    </div>
  );
}
function Dashboard({
  open,
  newOrder,
  newBill,
  reports,
  customers,
}: {
  open: (c: Customer) => void;
  newOrder: () => void;
  newBill: () => void;
  reports: () => void;
  customers: () => void;
}) {
  const {
    data,
    error: queryError,
    refetch,
  } = useQuery({ ...api.dashboardOptions(), enabled: api.configured });
  const finance = useQuery({ ...api.financeOptions(), enabled: api.configured });
  const [actionError, setError] = useState('');
  const error = actionError || queryError?.message || '';
  return (
    <>
      <section className="nb-welcome" aria-labelledby="welcome-heading">
        <div className="nb-welcome-copy">
          <span className="nb-eyebrow">
            <span /> WELCOME TO VASTRA
          </span>
          <h1 id="welcome-heading">Your shop, at a glance</h1>
          <p>
            Customers, photos, orders and bills.
            <br />
            Everything you need for today.
          </p>
          <div className="nb-welcome-tags">
            <span>
              <BookOpen size={16} /> Customer details
            </span>
            <span>
              <Scissors size={16} /> Easy order keeping
            </span>
          </div>
        </div>
        <div className="nb-welcome-art" aria-hidden="true">
          <img src="/vastra-wordmark.svg" alt="" />
          <span className="nb-art-caption">Made with care. Stitched for you.</span>
        </div>
      </section>
      <div className="nb-section-title">
        <div>
          <span className="nb-eyebrow">LET’S GET STARTED</span>
          <h2>What would you like to do?</h2>
        </div>
        <span className="nb-date">
          <CalendarDays size={16} />{' '}
          {new Intl.DateTimeFormat('en-IN', {
            day: 'numeric',
            month: 'short',
            weekday: 'short',
          }).format(new Date())}
        </span>
      </div>
      <div className="nb-dashboard-actions">
        {[
          {
            name: 'Customers',
            icon: Users,
            action: customers,
            tone: 'sage',
            hint: 'Find or add a customer',
            detail: 'Phone numbers, photos & past orders',
          },
          {
            name: 'New Order',
            icon: Scissors,
            action: newOrder,
            tone: 'peach',
            hint: 'Save a new order',
            detail: 'Choose photos & add work notes',
          },
          {
            name: 'Create Bill',
            icon: ReceiptText,
            action: newBill,
            tone: 'lavender',
            hint: 'Make a customer bill',
            detail: 'Add prices & see the amount left',
          },
          {
            name: 'Reports',
            icon: FileDown,
            action: reports,
            tone: 'sand',
            hint: 'Check your shop records',
            detail: 'Choose dates, view & download',
          },
        ].map((a) => (
          <button
            key={a.name}
            onClick={a.action}
            className={`nb-action-${a.tone}`}
            aria-label={a.name}
          >
            <div className="nb-action-top">
              <span className="nb-action-icon">
                <a.icon size={25} strokeWidth={1.7} />
              </span>
              <ArrowUpRight size={20} className="nb-action-arrow" />
            </div>
            <small>{a.hint}</small>
            <span className="nb-action-name">{a.name}</span>
            <span className="nb-action-detail">{a.detail}</span>
          </button>
        ))}
      </div>
      <ErrorBox error={error} />
      {error && (
        <Button
          variant="secondary"
          onClick={() => {
            setError('');
            void refetch();
          }}
        >
          Retry loading
        </Button>
      )}
      <section className="nb-panel" aria-label="This month’s money">
        <h2>
          This month · {new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
        </h2>
        <p>
          Stitching income is the final bill total after discounts, including unpaid amounts. Profit
          is income minus expenses.
        </p>
        <ErrorBox error={finance.error?.message || ''} />
        {finance.isError && (
          <Button variant="secondary" onClick={() => void finance.refetch()}>
            Retry monthly totals
          </Button>
        )}
        <div className="nb-finance-cards">
          {[
            ['Total stitching', finance.data?.income],
            ['Total expenses', finance.data?.expenses],
            ['Profit', finance.data?.profit],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <span>{label}</span>
              <b>{typeof value === 'number' ? money(value) : '—'}</b>
            </div>
          ))}
        </div>
      </section>
      <div className="nb-stats">
        <div>
          <span className="nb-stat-icon">
            <Users size={22} />
          </span>
          <span className="nb-stat-label">
            Total customers<small>Saved in your shop</small>
          </span>
          <b>{data?.count ?? '—'}</b>
        </div>
        <div>
          <span className="nb-stat-icon nb-stat-peach">
            <Scissors size={22} />
          </span>
          <span className="nb-stat-label">
            Today’s orders<small>Orders saved today</small>
          </span>
          <b>{data?.today ?? '—'}</b>
        </div>
      </div>
      <section className="nb-panel nb-find-panel">
        <div className="nb-section-title">
          <div>
            <h2>
              <Search size={21} /> Find a customer
            </h2>
            <p>A name or mobile number is all you need.</p>
          </div>
          <span className="nb-section-chip">
            <BookOpen size={15} /> Customer book
          </span>
        </div>
        <CustomerPicker onPick={open} />
      </section>
      <div className="nb-two">
        <section className="nb-panel">
          <h2>
            <Users size={20} /> Recent customers
          </h2>
          {data?.recent.map((c) => (
            <button className="nb-list-link" key={c.id} onClick={() => open(c)}>
              <b>{c.name}</b>
              <span>{c.phone}</span>
            </button>
          ))}
          {(!data || !data.recent.length) && (
            <div className="nb-empty">
              <span>
                <Users size={25} />
              </span>
              <strong>
                {!api.configured
                  ? 'Your customer book starts here'
                  : data
                    ? 'A new face? Add them to your book.'
                    : 'Opening your customer book…'}
              </strong>
              <p>
                {!api.configured
                  ? 'Connect your shop to start keeping everyone’s details together.'
                  : data
                    ? 'Add your first customer using the search box above.'
                    : 'Your recent customers will appear here.'}
              </p>
            </div>
          )}
        </section>
        <section className="nb-panel">
          <h2>
            <Clock3 size={20} /> Today’s recent orders
          </h2>
          {data?.orders.map((o) => (
            <button
              className="nb-list-link"
              key={o.id}
              onClick={() =>
                void api
                  .getCustomer(o.customer_id)
                  .then(open)
                  .catch((e) => setError(e.message))
              }
            >
              <b>{o.customers.name}</b>
              <span>
                {o.order_number} · {o.order_date}
              </span>
            </button>
          ))}
          {(!data || !data.orders.length) && (
            <div className="nb-empty nb-empty-peach">
              <span>
                <Scissors size={25} />
              </span>
              <strong>
                {!api.configured
                  ? 'Ready for the next great fit'
                  : data
                    ? 'No orders yet today'
                    : 'Checking today’s orders…'}
              </strong>
              <p>
                {!api.configured
                  ? 'Once connected, the orders you save today will appear here.'
                  : data
                    ? 'Orders you save today will appear here.'
                    : 'Just gathering the details.'}
              </p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
