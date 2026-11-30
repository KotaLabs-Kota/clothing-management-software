import { useQuery } from '@tanstack/react-query';
import { setCacheOwner } from './notebook/cache';
import { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button, Field, ErrorBox } from './components/ui';
import { cleanNativeShareCache } from './native';
import * as api from './notebook/repository';
import { CustomerDetail, CustomerPicker } from './notebook/Customers';
import type { Customer } from './notebook/model';
import NewOrder from './notebook/NewOrder';
import Billing from './notebook/Billing';
import Reports from './notebook/Reports';
import { AccessBoundary, privateAdminRoute } from './notebook/Admin';
const navigation = [
  { name: 'Dashboard', icon: BookOpen },
  { name: 'Customers', icon: Users },
  { name: 'New Order', icon: Plus },
  { name: 'Create Bill', icon: ReceiptText },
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
          <Scissors size={30} />
        </span>
        <span className="nb-eyebrow">
          {privateAdminRoute() ? 'RESTRICTED ACCESS' : 'YOUR EVERYDAY TAILORING COMPANION'}
        </span>
        <h1>
          {privateAdminRoute() ? 'Administrator sign-in' : 'Welcome to KotaLabs'}
          <span className="nb-brand-dot">.</span>
        </h1>
        <p>
          {privateAdminRoute()
            ? 'Sign in with your provisioned administrator account.'
            : 'Good to see you. Sign in to open your shop notebook.'}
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
        <p>
          Accounts and password resets are managed by the shop owner. There is no public sign-up.
        </p>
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
    [billKey, setBillKey] = useState(0);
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
        <a href="#Dashboard" aria-label="KotaLabs dashboard">
          <span className="nb-brand-mark">
            <Scissors size={25} strokeWidth={1.7} />
          </span>
          <span>
            KotaLabs<span className="nb-brand-dot">.</span>
            <small>Your tailoring companion</small>
          </span>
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
            onClick={() => go(p.name)}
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
                  <span className="nb-eyebrow">FAMILIAR FACES, ALL IN ONE PLACE</span>
                  <h1>Customers</h1>
                  <p>A little book of your customers, their measurements and their stories.</p>
                </div>
              </div>
              <section className="nb-panel">
                <CustomerPicker onPick={(c) => go('Customers', c.id)} />
              </section>
            </>
          ))}
        <div hidden={current.page !== 'New Order'}>
          <NewOrder
            key={orderKey}
            initial={orderSeed}
            active={current.page === 'New Order'}
            onFresh={() => startOrder()}
          />
        </div>
        <div hidden={current.page !== 'Create Bill'}>
          <Billing
            key={billKey}
            initial={billSeed}
            active={current.page === 'Create Bill'}
            onFresh={() => startBill()}
          />
        </div>
        {current.page === 'Reports' && <Reports />}
      </main>
      <footer className="nb-footer">
        <Scissors size={16} aria-hidden="true" /> Made for your everyday stitching.
        <span>Private records · Photo history kept · Selected designs saved with orders</span>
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
  const [actionError, setError] = useState('');
  const error = actionError || queryError?.message || '';
  return (
    <>
      <section className="nb-welcome" aria-labelledby="welcome-heading">
        <div className="nb-welcome-copy">
          <span className="nb-eyebrow">
            <span /> A LITTLE MORE ORGANISED, EVERY DAY
          </span>
          <h1 id="welcome-heading">Your shop notebook</h1>
          <p>
            More time for the craft.
            <br />
            Less time looking for the details.
          </p>
          <div className="nb-welcome-tags">
            <span>
              <BookOpen size={16} /> Customers to remember
            </span>
            <span>
              <Scissors size={16} /> Orders made simple
            </span>
          </div>
        </div>
        <div className="nb-welcome-art" aria-hidden="true">
          <svg viewBox="0 0 340 220" fill="none">
            <circle cx="183" cy="113" r="97" fill="#c8e4d9" />
            <path
              d="M18 163C72 196 86 129 52 125C20 123 65 218 145 184M242 34C296 8 329 57 296 73C270 84 259 42 321 112"
              stroke="#6b9b88"
              strokeWidth="2"
              strokeDasharray="5 6"
              strokeLinecap="round"
            />
            <g transform="rotate(-8 176 110)">
              <rect x="105" y="31" width="133" height="168" rx="12" fill="#85b7a1" />
              <rect x="98" y="24" width="133" height="168" rx="12" fill="#fffdf6" />
              <path d="M120 24V192" stroke="#e5c4a7" strokeWidth="2" />
              <path
                d="M139 65H207M139 85H193M139 121H207M139 141H198M139 161H177"
                stroke="#d4ddd3"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <rect x="138" y="43" width="40" height="6" rx="3" fill="#377a66" />
              <path
                d="M140 100L145 105L154 95"
                stroke="#377a66"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M91 48H107M91 77H107M91 106H107M91 135H107M91 164H107"
                stroke="#d49d70"
                strokeWidth="5"
                strokeLinecap="round"
              />
            </g>
            <g transform="rotate(23 251 121)">
              <rect x="245" y="65" width="13" height="107" rx="4" fill="#db9870" />
              <path d="M245 158L251.5 177L258 158" fill="#f0d7b5" />
              <path d="M249 169L251.5 177L254 169" fill="#315b50" />
              <path d="M245 77H258" stroke="#f9d9bd" strokeWidth="5" />
            </g>
            <circle cx="77" cy="66" r="24" fill="#f6d6b5" />
            <path
              d="M67 66L74 73L88 59"
              stroke="#89512b"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="287" cy="169" r="27" fill="#fff5df" />
            <path
              d="M274 169H300M287 156V182"
              stroke="#9b7041"
              strokeWidth="2"
              strokeDasharray="3 3"
            />
            <circle cx="287" cy="169" r="17" stroke="#d9bc91" strokeWidth="2" />
          </svg>
          <span className="nb-art-caption">Every detail, in good hands.</span>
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
            hint: 'Find a familiar face',
            detail: 'Photos, orders & history',
          },
          {
            name: 'New Order',
            icon: Scissors,
            action: newOrder,
            tone: 'peach',
            hint: 'Bring an idea to life',
            detail: 'Measurements & instructions',
          },
          {
            name: 'Create Bill',
            icon: ReceiptText,
            action: newBill,
            tone: 'lavender',
            hint: 'Wrap up the details',
            detail: 'Itemised bills & payments',
          },
          {
            name: 'Reports',
            icon: FileDown,
            action: reports,
            tone: 'sand',
            hint: 'See it all together',
            detail: 'Date-wise PDF & CSV',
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
      <div className="nb-stats">
        <div>
          <span className="nb-stat-icon">
            <Users size={22} />
          </span>
          <span className="nb-stat-label">
            Total customers<small>Your growing customer book</small>
          </span>
          <b>{data?.count ?? '—'}</b>
        </div>
        <div>
          <span className="nb-stat-icon nb-stat-peach">
            <Scissors size={22} />
          </span>
          <span className="nb-stat-label">
            Today’s orders<small>A little look at today</small>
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
                    ? 'A fresh start for today'
                    : 'Checking today’s orders…'}
              </strong>
              <p>
                {!api.configured
                  ? 'Once connected, the orders you save today will appear here.'
                  : data
                    ? 'New orders will be right here when you save them.'
                    : 'Just gathering the details.'}
              </p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
