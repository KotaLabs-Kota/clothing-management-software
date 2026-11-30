import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { BookOpen, Users, Plus, ReceiptText, FileDown, LogOut, Search } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button, Field, ErrorBox } from './components/ui';
import { cleanNativeShareCache } from './native';
import * as api from './notebook/repository';
import { CustomerDetail, CustomerPicker } from './notebook/Customers';
import type { Customer } from './notebook/model';
import NewOrder from './notebook/NewOrder';
import Billing from './notebook/Billing';
import Reports from './notebook/Reports';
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
export default function App() {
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
  return <Workspace key={session?.user.id || 'setup'} signedIn={Boolean(session)} />;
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
        <h1>KotaLabs</h1>
        <p>Your tailoring notebook</p>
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
function Workspace({ signedIn }: { signedIn: boolean }) {
  const [current, setCurrent] = useState(route),
    [selected, setSelected] = useState<Customer>(),
    [error, setError] = useState(''),
    [online, setOnline] = useState(navigator.onLine),
    [orderSeed, setOrderSeed] = useState<Customer>(),
    [billSeed, setBillSeed] = useState<Customer>(),
    [orderKey, setOrderKey] = useState(0),
    [billKey, setBillKey] = useState(0);
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();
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
  useEffect(() => {
    let live = true;
    if (!current.id) {
      setSelected(undefined);
      return;
    }
    setSelected(undefined);
    api
      .getCustomer(current.id)
      .then((c) => {
        if (live) setSelected(c);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [current.id]);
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
          <BookOpen size={28} />
          <span>
            KotaLabs<small>Tailoring notebook</small>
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
          <div className="nb-notice" role="status">
            Setup needed:{' '}
            {!api.configured ? 'Supabase sign-in and records are not connected. ' : ''}
            {!api.photoServiceReady ? 'Private measurement-photo storage is not connected. ' : ''}No
            sample records are used. Ask the administrator to complete setup before shop use.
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
              <h1>Customers</h1>
              <p>Find a customer, open their notebook photographs, orders and bills.</p>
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
          <Billing key={billKey} initial={billSeed} onFresh={() => startBill()} />
        </div>
        {current.page === 'Reports' && <Reports />}
      </main>
      <footer className="nb-footer">
        Private shop records · Measurement history is kept. Designs are temporary.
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
  const [data, setData] = useState<Awaited<ReturnType<typeof api.dashboard>>>(),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!api.configured) return;
    let live = true;
    api
      .dashboard()
      .then((d) => {
        if (live) setData(d);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [revision]);
  return (
    <>
      <h1>Your shop notebook</h1>
      <p>Customers, measurement photographs, orders and bills.</p>
      <div className="nb-dashboard-actions">
        {[
          { name: 'Customers', icon: Users, action: customers },
          { name: 'New Order', icon: Plus, action: newOrder },
          { name: 'Create Bill', icon: ReceiptText, action: newBill },
          { name: 'Reports', icon: FileDown, action: reports },
        ].map((a) => (
          <button key={a.name} onClick={a.action}>
            <a.icon size={28} />
            <span>{a.name}</span>
          </button>
        ))}
      </div>
      <ErrorBox error={error} />
      {error && (
        <Button
          variant="secondary"
          onClick={() => {
            setError('');
            setRevision((r) => r + 1);
          }}
        >
          Retry loading
        </Button>
      )}
      <div className="nb-stats">
        <div>
          <span>Total customers</span>
          <b>{data?.count ?? '—'}</b>
        </div>
        <div>
          <span>Today’s orders</span>
          <b>{data?.today ?? '—'}</b>
        </div>
      </div>
      <section className="nb-panel">
        <h2>
          <Search size={22} />
          Find a customer
        </h2>
        <CustomerPicker onPick={open} />
      </section>
      <div className="nb-two">
        <section className="nb-panel">
          <h2>Recent customers</h2>
          {data?.recent.map((c) => (
            <button className="nb-list-link" key={c.id} onClick={() => open(c)}>
              <b>{c.name}</b>
              <span>{c.phone}</span>
            </button>
          ))}
          {data && !data.recent.length && <p>No customers yet.</p>}
        </section>
        <section className="nb-panel">
          <h2>Today’s recent orders</h2>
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
          {data && !data.orders.length && <p>No orders today.</p>}
        </section>
      </div>
    </>
  );
}
