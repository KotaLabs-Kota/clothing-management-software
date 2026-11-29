import { useEffect, useState, useRef } from 'react';
import {
  LayoutDashboard,
  Users,
  Ruler,
  ScanLine,
  PenTool,
  ShoppingBag,
  Scissors,
  Settings as SettingsIcon,
  Search,
  Bell,
  ChevronDown,
  Plus,
  HelpCircle,
  ArrowUpRight,
  Menu,
  X,
  WifiOff,
  CheckCheck,
  ChevronRight,
  Sparkles,
  CircleCheck,
  AlertCircle,
  LogIn,
  LoaderCircle,
  RefreshCcw,
  Download,
} from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { StoreProvider, useStore } from './store';
import { firebaseConfigured, login } from './db';
import { cleanNativeShareCache } from './native';
import { initials, today, type Customer, type Order } from './types';
import { Button, Avatar, Modal, Field, ErrorBox, Empty } from './components/ui';
import { CustomerForm, OrderForm } from './components/forms';
import Dashboard from './pages/Dashboard';
import Customers, { CustomerDetail, Measurements } from './pages/Customers';
import Orders, { Tailors } from './pages/Orders';
import Scanner from './pages/Scanner';
import DesignStudio from './pages/DesignStudio';
import Settings from './pages/Settings';
const pages = [
  { name: 'Dashboard', icon: LayoutDashboard },
  { name: 'Customers', icon: Users },
  { name: 'Measurements', icon: Ruler },
  { name: 'Scan Bills', icon: ScanLine },
  { name: 'Design Studio', icon: PenTool },
  { name: 'Orders', icon: ShoppingBag },
  { name: 'Tailors', icon: Scissors },
  { name: 'Settings', icon: SettingsIcon },
];
const hashPage = () => {
  const n = decodeURIComponent(location.hash.slice(1) || 'Dashboard');
  return pages.some((p) => p.name === n) ? n : 'Dashboard';
};
export default function App() {
  return (
    <StoreProvider>
      <Workspace />
    </StoreProvider>
  );
}
function Workspace() {
  const {
    ready,
    user,
    demo,
    localOnly,
    data,
    customerById,
    online,
    syncState,
    pending,
    error,
    sync,
    notification,
  } = useStore();
  const [page, setPage] = useState(hashPage),
    [customer, setCustomer] = useState<Customer>(),
    [addCustomer, setAddCustomer] = useState(false),
    [addOrder, setAddOrder] = useState(false),
    [order, setOrder] = useState<Order>(),
    [search, setSearch] = useState(''),
    [searchOpen, setSearchOpen] = useState(false),
    [notifications, setNotifications] = useState(false),
    [help, setHelp] = useState(false),
    [mobileMenu, setMobileMenu] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const {
    needRefresh: [needRefresh],
    offlineReady: [offlineReady],
    updateServiceWorker,
  } = useRegisterSW();
  useEffect(() => {
    void cleanNativeShareCache();
  }, []);
  useEffect(() => {
    const listener = () => {
      setPage(hashPage());
      setMobileMenu(false);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', listener);
    const click = (e: MouseEvent) => {
      if (!searchRef.current?.contains(e.target as Node)) setSearchOpen(false);
    };
    document.addEventListener('mousedown', click);
    return () => {
      window.removeEventListener('hashchange', listener);
      document.removeEventListener('mousedown', click);
    };
  }, []);
  const navigate = (p: string) => {
    location.hash = encodeURIComponent(p);
    setPage(p);
    setMobileMenu(false);
    setNotifications(false);
    window.scrollTo(0, 0);
  };
  if (firebaseConfigured && !user) return <Login />;
  if (!ready)
    return (
      <div className="app-loading">
        <div className="brand-logo">
          <Scissors size={30} />
        </div>
        <h2>KotaLabs</h2>
        <LoaderCircle size={23} className="spin" />
        <p>{error || 'Getting your workspace ready…'}</p>
      </div>
    );
  const due = data.orders.filter((o) => o.deliveryDate <= today() && o.status !== 'Delivered');
  const matches = data.customers
    .filter((c) => `${c.name} ${c.phone} ${c.id}`.toLowerCase().includes(search.toLowerCase()))
    .slice(0, 6);
  return (
    <div className={`app-shell ${localOnly ? 'phone-app' : ''}`}>
      <div
        className={`sidebar-scrim ${mobileMenu ? 'visible' : ''}`}
        onClick={() => setMobileMenu(false)}
      />
      <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>
        <button
          className="brand"
          onClick={() => navigate('Dashboard')}
          aria-label="KotaLabs dashboard"
        >
          <span className="brand-logo">
            <Scissors size={25} />
          </span>
          <span>
            KotaLabs<span className="brand-subtitle">THE TAILOR’S WORKSPACE</span>
          </span>
        </button>
        <div className="workspace-switch">
          <span className="workspace-avatar">K</span>
          <div>
            <strong>{data.settings[0]?.businessName || 'KotaLabs Tailors'}</strong>
            <span>
              {localOnly ? 'My shop · this phone' : demo ? 'Demo workspace' : 'Team workspace'}
              <i />
            </span>
          </div>
          <button
            className="icon-btn"
            aria-label="Workspace settings"
            onClick={() => navigate('Settings')}
          >
            <ChevronDown size={15} />
          </button>
        </div>
        <div className="nav-label">WORKSPACE</div>
        <nav>
          {pages.map((p, i) => (
            <div key={p.name}>
              {i === 7 && <div className="nav-divider" />}
              <button
                className={`nav-item ${page === p.name ? 'active' : ''}`}
                onClick={() => navigate(p.name)}
              >
                <p.icon size={19} strokeWidth={page === p.name ? 2.1 : 1.7} />
                <span>{p.name}</span>
                {p.name === 'Orders' && (
                  <span className="nav-count">
                    {data.orders.filter((o) => !['Delivered', 'Ready'].includes(o.status)).length}
                  </span>
                )}
                {p.name === 'Design Studio' && <span className="new-tag">NEW</span>}
              </button>
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="craft-card">
            <div className="craft-card-icon">
              <Sparkles size={18} />
            </div>
            <h3>Your craft. Simplified.</h3>
            <p>
              A little less admin.
              <br />A lot more room to create.
            </p>
            <button onClick={() => setHelp(true)}>
              Make yourself at home
              <ArrowUpRight size={15} />
            </button>
          </div>
          <button className="sidebar-help" onClick={() => setHelp(true)}>
            <HelpCircle size={18} />
            <span>Help & getting started</span>
            <ArrowUpRight size={14} />
          </button>
          <button
            className="sidebar-sync"
            onClick={() => (demo || localOnly ? navigate('Settings') : void sync())}
          >
            <span className={`sync-dot ${!online || error ? 'offline' : ''}`} />
            <span>
              {!online
                ? 'Working offline'
                : demo || localOnly
                  ? 'Saved on this device'
                  : pending
                    ? `${pending} changes to sync`
                    : 'Workspace up to date'}
            </span>
            {online ? <CheckCheck size={14} /> : <WifiOff size={14} />}
          </button>
          <span className="version">
            KOTALABS WORKSPACE <span>V 1.0</span>
          </span>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="mobile-menu icon-btn"
              aria-label="Open navigation"
              onClick={() => setMobileMenu(true)}
            >
              <Menu size={22} />
            </button>
            <span className="breadcrumb-home">Workspace</span>
            <ChevronRight size={14} />
            <strong>{page}</strong>
          </div>
          <div className="topbar-actions">
            <div className="global-search" ref={searchRef}>
              <Search size={17} />
              <input
                aria-label="Search all customers"
                placeholder="Find a customer…"
                value={search}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setSearchOpen(false);
                  if (e.key === 'Enter' && matches[0]) {
                    setCustomer(matches[0]);
                    setSearchOpen(false);
                  }
                }}
              />
              <span className="search-key">⌕</span>
              {searchOpen && (
                <div className="search-results">
                  <div className="dropdown-label">
                    {search ? 'SEARCH RESULTS' : 'RECENT CUSTOMERS'}
                  </div>
                  {matches.map((c, i) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        setCustomer(c);
                        setSearchOpen(false);
                        setSearch('');
                      }}
                    >
                      <Avatar name={c.name} index={i} small />
                      <span>
                        <b>{c.name}</b>
                        <small>{c.phone}</small>
                      </span>
                      <ArrowUpRight size={15} />
                    </button>
                  ))}
                  {!matches.length && (
                    <p className="help-text">No customer found. Try a name or mobile number.</p>
                  )}
                </div>
              )}
            </div>
            <div className="notification-wrap">
              <button
                className={`notification-button icon-btn ${notifications ? 'active' : ''}`}
                aria-label="Delivery notifications"
                onClick={() => setNotifications(!notifications)}
              >
                <Bell size={20} />
                {due.length > 0 && <i />}
              </button>
              {notifications && (
                <div className="notifications-dropdown">
                  <div className="dropdown-label">DELIVERIES TO KEEP AN EYE ON</div>
                  {due.length ? (
                    due.slice(0, 5).map((o) => (
                      <button
                        key={o.id}
                        onClick={() => {
                          setOrder(o);
                          setNotifications(false);
                        }}
                      >
                        <span className="quick-icon orange">
                          <ShoppingBag size={17} />
                        </span>
                        <div>
                          <b>{customerById.get(o.customerId || '')?.name}</b>
                          <small>
                            {o.garmentType} · {o.deliveryDate < today() ? 'Overdue' : 'Due today'}
                          </small>
                        </div>
                        <ArrowUpRight size={15} />
                      </button>
                    ))
                  ) : (
                    <p className="help-text">All caught up. No deliveries due today.</p>
                  )}
                  <button className="text-link" onClick={() => navigate('Orders')}>
                    View all orders <ArrowUpRight size={14} />
                  </button>
                </div>
              )}
            </div>
            <div className="topbar-separator" />
            <button className="profile-button" onClick={() => navigate('Settings')}>
              <span className="profile-avatar">
                {user?.email ? initials(user.email.slice(0, user.email.indexOf('@'))) : 'KS'}
              </span>
              <span className="profile-text">
                <b>
                  {localOnly
                    ? data.settings[0]?.businessName || 'My shop'
                    : demo
                      ? 'KotaLabs Studio'
                      : user?.email?.split('@')[0]}
                </b>
                <small>{demo || localOnly ? 'Shop workspace' : 'Staff account'}</small>
              </span>
              <ChevronDown size={14} />
            </button>
          </div>
        </header>
        {demo && (
          <div className="demo-strip">
            <span>
              <span className="mini-dot" /> DEMO WORKSPACE
            </span>
            <p>Explore with sample records. Everything stays in this browser.</p>
            <button onClick={() => navigate('Settings')}>
              Connect your business
              <ArrowUpRight size={13} />
            </button>
          </div>
        )}
        {localOnly && (
          <div className="demo-strip local-strip">
            <span>
              <span className="mini-dot" /> ON THIS PHONE
            </span>
            <p>Your records stay on this phone. Save a backup regularly.</p>
            <button onClick={() => navigate('Settings')}>
              Save a backup
              <ArrowUpRight size={13} />
            </button>
          </div>
        )}
        {!online && (
          <div className="offline-strip">
            <WifiOff size={15} />
            You’re offline. Changes are saved on this device
            {demo || localOnly ? '.' : ' and will sync when you reconnect.'}
          </div>
        )}
        {!demo && error && (
          <div className="offline-strip error">
            <AlertCircle size={16} />
            {localOnly
              ? 'Your phone storage needs attention. Open Settings to review.'
              : 'Sync needs attention. Your pending changes are still on this device.'}
            <button onClick={() => navigate('Settings')}>Review</button>
          </div>
        )}
        {(needRefresh || offlineReady) && (
          <div className="update-strip">
            <CircleCheck size={16} />
            {needRefresh
              ? 'A new version is available. Save your work before updating.'
              : 'App ready for offline use. OCR models are cached separately on first scan.'}
            {needRefresh && (
              <button onClick={() => void updateServiceWorker(true)}>Update now</button>
            )}
          </div>
        )}
        <main className={`content ${page === 'Design Studio' ? 'content-studio' : ''}`}>
          {page === 'Dashboard' && (
            <Dashboard
              navigate={navigate}
              addCustomer={() => setAddCustomer(true)}
              openCustomer={setCustomer}
              addOrder={() => setAddOrder(true)}
              openOrder={setOrder}
            />
          )}
          {page === 'Customers' && (
            <Customers onOpen={setCustomer} onAdd={() => setAddCustomer(true)} />
          )}
          {page === 'Measurements' && <Measurements />}
          {page === 'Scan Bills' && <Scanner />}
          <div hidden={page !== 'Design Studio'}>
            <DesignStudio active={page === 'Design Studio'} />
          </div>
          {page === 'Orders' && <Orders onOpen={setOrder} onAdd={() => setAddOrder(true)} />}
          {page === 'Tailors' && <Tailors />}
          {page === 'Settings' && <Settings />}
        </main>
      </div>
      {localOnly && (
        <nav className="phone-nav" aria-label="Phone navigation">
          {[pages[0], pages[1], pages[4], pages[5]].map((item) => (
            <button
              key={item.name}
              aria-label={`Go to ${item.name}`}
              aria-current={page === item.name ? 'page' : undefined}
              onClick={() => navigate(item.name)}
            >
              <item.icon size={22} />
              <span>
                {item.name === 'Design Studio'
                  ? 'Design'
                  : item.name === 'Dashboard'
                    ? 'Home'
                    : item.name}
              </span>
            </button>
          ))}
          <button
            aria-label="More shop tools"
            aria-expanded={mobileMenu}
            onClick={() => setMobileMenu(!mobileMenu)}
          >
            <Menu size={22} />
            <span>More</span>
          </button>
        </nav>
      )}
      {addCustomer && <CustomerForm onClose={() => setAddCustomer(false)} onSaved={setCustomer} />}
      {customer && <CustomerDetail customer={customer} onClose={() => setCustomer(undefined)} />}
      {addOrder && <OrderForm onClose={() => setAddOrder(false)} />}
      {order && <OrderForm order={order} onClose={() => setOrder(undefined)} />}
      {help && (
        <Modal
          title="Welcome to your new workspace"
          subtitle="Less paperwork. More time for your craft."
          onClose={() => setHelp(false)}
        >
          <div className="form-body help-guide">
            {[
              {
                icon: Users,
                title: '1. Begin with your customer',
                text: 'Add a name and mobile number, or find a familiar face using search. Duplicate numbers are detected.',
              },
              {
                icon: Ruler,
                title: '2. Capture the perfect fit',
                text: 'Save measurements for each garment. Copy and revise previous values without losing the originals.',
              },
              {
                icon: ScanLine,
                title: '3. Bring old records along',
                text: 'Photograph a bill, check every extracted value, then save. Photos remain on this device.',
              },
              {
                icon: PenTool,
                title: '4. Draw. Annotate. Share.',
                text: 'Use the studio with a stylus or your finger. Export a PNG and send measurements through WhatsApp.',
              },
              {
                icon: ShoppingBag,
                title: '5. Follow every stitch',
                text: 'Create orders, assign tailors, and update progress. Back up your records and local photos from Settings.',
              },
            ].map((s) => (
              <div key={s.title}>
                <span className="quick-icon blue">
                  <s.icon size={20} />
                </span>
                <div>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </div>
              </div>
            ))}
            <Button className="full" onClick={() => setHelp(false)}>
              Let’s make something exceptional
              <ArrowUpRight size={17} />
            </Button>
          </div>
        </Modal>
      )}
      {notification && (
        <div
          className={`toast ${notification.type === 'error' ? 'toast-error' : ''}`}
          role="status"
        >
          {notification.type === 'error' ? <AlertCircle size={20} /> : <CircleCheck size={20} />}
          <span>{notification.text}</span>
        </div>
      )}
    </div>
  );
}
function Login() {
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [loading, setLoading] = useState(false),
    [error, setError] = useState('');
  return (
    <div className="login-screen">
      <div className="login-brand">
        <span className="brand-logo">
          <Scissors size={28} />
        </span>
        KotaLabs
      </div>
      <div className="login-card panel">
        <span className="eyebrow">THE TAILOR’S WORKSPACE</span>
        <h1>
          Welcome back<span className="blue-dot">.</span>
        </h1>
        <p>A perfect fit starts with the right workspace.</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setLoading(true);
            setError('');
            try {
              await login(email, password);
            } catch {
              setError(
                'Unable to sign in. Check your staff email and password, and your connection.',
              );
            } finally {
              setLoading(false);
            }
          }}
        >
          <ErrorBox error={error} />
          <Field label="Staff email">
            <input
              required
              autoComplete="username"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@yourbusiness.com"
            />
          </Field>
          <Field label="Password">
            <input
              required
              autoComplete="current-password"
              type="password"
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <Button className="full" loading={loading}>
            <LogIn size={18} />
            Sign in to your workspace
          </Button>
        </form>
        <p className="help-text">
          Accounts are created by your shop administrator. Contact them for access or a password
          reset.
        </p>
      </div>
      <span className="login-footer">Your customers. Your craft. Beautifully organised.</span>
    </div>
  );
}
