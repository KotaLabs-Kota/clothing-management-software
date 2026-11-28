import { shortId } from '../types';
import {
  Users,
  ShoppingBag,
  CircleCheck,
  UserPlus,
  Plus,
  ScanLine,
  PenTool,
  Search,
  ArrowUpRight,
  ArrowRight,
  Shirt,
  Clock3,
  CalendarDays,
  Scissors,
  MoveUpRight,
} from 'lucide-react';
import { useStore } from '../store';
import { today, formatDate, type Customer, type Order } from '../types';
import { Avatar, StatusBadge, ViewAll, Empty } from '../components/ui';
export interface DashboardActions {
  navigate: (page: string) => void;
  addCustomer: () => void;
  openCustomer: (c: Customer) => void;
  addOrder: () => void;
  openOrder: (o: Order) => void;
}
export default function Dashboard({
  navigate,
  addCustomer,
  openCustomer,
  addOrder,
  openOrder,
}: DashboardActions) {
  const { data, demo } = useStore();
  const { customers, orders } = data;
  const date = today();
  const recent = [...customers].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  const pending = orders.filter((o) => o.status !== 'Delivered' && o.status !== 'Ready').length,
    ready = orders.filter((o) => o.status === 'Ready').length;
  const todays = customers.filter(
    (c) => new Date(c.createdAt).toLocaleDateString('en-CA') === date,
  ).length;
  const due = [...orders]
    .filter((o) => o.status !== 'Delivered')
    .sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate))
    .slice(0, 4);
  const spark = (records: { createdAt: string }[], cumulative = false) => {
    const points = Array.from({ length: 10 }, (_, i) => {
      const end = new Date();
      end.setHours(23, 59, 59, 999);
      end.setDate(end.getDate() - (9 - i));
      const start = new Date(end);
      start.setHours(0, 0, 0, 0);
      return records.filter((r) => {
        const n = new Date(r.createdAt).getTime();
        return n <= end.getTime() && (cumulative || n >= start.getTime());
      }).length;
    });
    const max = Math.max(1, ...points);
    return points.map((n) => 5 + (n / max) * 25);
  };
  const metrics = [
    {
      label: 'Total customers',
      value: customers.length,
      icon: Users,
      color: 'blue',
      detail: `${todays} added today`,
      foot: 'Every fit begins with a relationship',
      spark: spark(customers, true),
    },
    {
      label: 'Total orders',
      value: orders.length,
      icon: ShoppingBag,
      color: 'violet',
      detail: `${pending} pending`,
      foot: 'From first stitch to final delivery',
      spark: spark(orders, true),
    },
    {
      label: 'Ready for delivery',
      value: ready,
      icon: CircleCheck,
      color: 'green',
      detail: 'Ready to collect',
      foot: 'A perfect fit, ready to go',
      spark: spark(orders.filter((o) => o.status === 'Ready')),
    },
    {
      label: 'Today’s customers',
      value: todays,
      icon: UserPlus,
      color: 'orange',
      detail: formatDate(date, { day: 'numeric', month: 'short' }),
      foot: 'A little more personal, every day',
      spark: spark(customers),
    },
  ];
  return (
    <div className="dashboard page-enter">
      <div className="page-title-row">
        <div>
          <div className="eyebrow">YOUR WORKSPACE, AT A GLANCE</div>
          <h1>
            Every detail. Every perfect fit<span className="blue-dot">.</span>
          </h1>
          <p>Welcome back! Let’s make something exceptional today.</p>
        </div>
        <div className="date-pill">
          <CalendarDays size={16} />
          {formatDate(date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
        </div>
      </div>
      <section className="welcome-banner">
        <div className="welcome-copy">
          <span className="banner-label">
            <span /> CRAFTED FOR YOUR CRAFT
          </span>
          <h2>
            Less paperwork.
            <br />
            More perfect stitches.
          </h2>
          <p>
            Your customers, measurements, and designs.
            <br />
            Beautifully organised in one place.
          </p>
          <button className="banner-cta" onClick={addCustomer}>
            <Plus size={17} />
            Add a customer
            <ArrowUpRight size={17} />
          </button>
        </div>
        <div className="tailor-art" aria-hidden="true">
          <svg viewBox="0 0 490 245">
            <defs>
              <pattern id="dots" width="18" height="18" patternUnits="userSpaceOnUse">
                <circle cx="1" cy="1" r=".8" fill="#fff" opacity=".12" />
              </pattern>
              <linearGradient id="shirt" x1="0" y1="0" x2="1" y2="1">
                <stop stopColor="#f3f5fd" />
                <stop offset="1" stopColor="#a5c5ed" />
              </linearGradient>
            </defs>
            <rect width="490" height="245" fill="url(#dots)" />
            <circle cx="265" cy="120" r="102" fill="#234d7c" opacity=".6" />
            <circle
              cx="265"
              cy="120"
              r="83"
              fill="none"
              stroke="#6992c2"
              opacity=".24"
              strokeDasharray="4 6"
            />
            <g transform="translate(175 17) rotate(9 90 100)">
              <path
                d="M57 18 82 11 107 18 143 38 159 80 131 91 120 66 125 191 40 191 44 66 31 91 3 80 20 38Z"
                fill="url(#shirt)"
                stroke="#e9f1ff"
                strokeWidth="2"
              />
              <path d="m57 18 25 28 25-28-10 38-15-10-15 10Z" fill="#f7faff" stroke="#86a5c9" />
              <path
                d="M82 47v144M43 174h81M23 38l21 28m99-28-23 28"
                fill="none"
                stroke="#7e9fca"
                strokeWidth="1.3"
              />
              <path d="M93 64h20v22l-10 5-10-5Z" fill="none" stroke="#86a5c9" />
              {[68, 91, 114, 137, 160].map((y) => (
                <circle key={y} cx="87" cy={y} r="1.7" fill="#466b9e" />
              ))}
            </g>
            <g transform="translate(90 134) rotate(-23)">
              <rect width="32" height="132" rx="5" fill="#e6bd7c" />
              <rect x="6" width="20" height="132" fill="#f3d69f" />
              {Array.from({ length: 15 }, (_, i) => (
                <path key={i} d={`M6 ${i * 9 + 7}h${i % 2 ? 7 : 12}`} stroke="#89704f" />
              ))}
            </g>
            <g
              transform="translate(348 127) rotate(23)"
              stroke="#b4cce9"
              strokeWidth="5"
              fill="none"
            >
              <circle cx="0" cy="67" r="13" />
              <circle cx="34" cy="67" r="13" />
              <path d="m8 55 27-64M26 55-1-9" />
              <circle cx="17" cy="34" r="3" fill="#7f9bbb" />
            </g>
            <g transform="translate(338 37) rotate(12)">
              <rect width="64" height="61" rx="11" fill="#31567f" stroke="#6282aa" />
              <path
                d="m17 32 10 10 20-23"
                fill="none"
                stroke="#a5d6cb"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </g>
            <path
              d="M115 91C68 28 152 9 166 55"
              stroke="#b0c5df"
              fill="none"
              opacity=".4"
              strokeDasharray="4 5"
            />
          </svg>
          <div className="art-note">
            <span>
              <Scissors size={14} />
            </span>{' '}
            Made for the way you work
          </div>
        </div>
      </section>
      <section className="metrics-grid">
        {metrics.map(({ label, value, icon: Icon, color, detail, foot, spark }) => (
          <div className="metric-card" key={label}>
            <div className="metric-top">
              <span>{label}</span>
              <div className={`metric-icon ${color}`}>
                <Icon size={19} />
              </div>
            </div>
            <div className="metric-middle">
              <strong>{String(value).padStart(2, '0')}</strong>
              <svg width="92" height="38" viewBox="0 0 94 38" aria-hidden="true">
                <path
                  d={`M${spark.map((n, i) => `${i * 10 + 2},${36 - n}`).join(' L')}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  className={color}
                />
              </svg>
            </div>
            <div className={`metric-detail ${color}`}>
              <span className="mini-dot" />
              {detail}
            </div>
            <p>{foot}</p>
          </div>
        ))}
      </section>
      <div className="section-label">
        <h2>A little less effort. A lot more done.</h2>
        <span>YOUR EVERYDAY ESSENTIALS</span>
      </div>
      <section className="quick-grid">
        {[
          {
            title: 'Add customer',
            description: 'Start a new customer record',
            icon: UserPlus,
            action: addCustomer,
            color: 'blue',
          },
          {
            title: 'Scan previous bill',
            description: 'Old bills, a fresh start',
            icon: ScanLine,
            action: () => navigate('Scan Bills'),
            color: 'violet',
          },
          {
            title: 'Create cloth design',
            description: 'Bring your ideas to life',
            icon: PenTool,
            action: () => navigate('Design Studio'),
            color: 'orange',
          },
          {
            title: 'Find a customer',
            description: 'A name or number is all it takes',
            icon: Search,
            action: () => navigate('Customers'),
            color: 'green',
          },
        ].map((a) => (
          <button key={a.title} className="quick-card" onClick={a.action}>
            <span className={`quick-icon ${a.color}`}>
              <a.icon size={21} />
            </span>
            <div>
              <h3>{a.title}</h3>
              <p>{a.description}</p>
            </div>
            <ArrowUpRight size={17} />
          </button>
        ))}
      </section>
      <div className="dashboard-columns">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>
                Recent customers <span className="count-chip">{customers.length}</span>
              </h2>
              <p>Familiar faces. New beginnings.</p>
            </div>
            <ViewAll onClick={() => navigate('Customers')} />
          </div>
          <div className="table-wrap">
            <table className="customer-mini">
              <thead>
                <tr>
                  <th>CUSTOMER</th>
                  <th>MOBILE NUMBER</th>
                  <th>ADDED ON</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {recent.map((c, i) => (
                  <tr
                    key={c.id}
                    onClick={() => openCustomer(c)}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') openCustomer(c);
                    }}
                  >
                    <td>
                      <div className="person-cell">
                        <Avatar name={c.name} index={i} />
                        <span>
                          <b>{c.name}</b>
                          <small>{shortId(c.id).replace('CUS-', 'KL-')}</small>
                        </span>
                      </div>
                    </td>
                    <td className="number-cell">{c.phone}</td>
                    <td>
                      {new Date(c.createdAt).toLocaleDateString('en-CA') === date ? (
                        <span className="today-label">Today</span>
                      ) : (
                        formatDate(c.createdAt, { day: 'numeric', month: 'short' })
                      )}
                    </td>
                    <td>
                      <ArrowRight size={16} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!recent.length && (
              <Empty
                title="Your first customer is waiting"
                action={
                  <button className="text-link" onClick={addCustomer}>
                    Add a customer
                  </button>
                }
              />
            )}
          </div>
        </section>
        <section className="panel overview-panel">
          <div className="panel-head">
            <div>
              <h2>Order overview</h2>
              <p>Every stitch, moving forward.</p>
            </div>
            <span className="subtle-icon">
              <ShoppingBag size={19} />
            </span>
          </div>
          <div className="donut-area">
            <div
              className="donut"
              style={{
                background: orders.length
                  ? `conic-gradient(#3878f6 0 ${(pending / orders.length) * 100}%, #35b89a ${(pending / orders.length) * 100}% ${((pending + ready) / orders.length) * 100}%,#dce6f1 ${((pending + ready) / orders.length) * 100}% 100%)`
                  : '#e9eef5',
              }}
            >
              <div>
                <strong>{String(orders.length).padStart(2, '0')}</strong>
                <span>Total orders</span>
              </div>
            </div>
            <div className="donut-legend">
              {[
                { name: 'Pending', value: pending, cls: 'blue' },
                { name: 'Ready', value: ready, cls: 'green' },
                {
                  name: 'Delivered',
                  value: orders.filter((o) => o.status === 'Delivered').length,
                  cls: 'gray',
                },
              ].map((x) => (
                <div key={x.name}>
                  <span className={`legend-dot ${x.cls}`} />
                  <span>{x.name}</span>
                  <b>{String(x.value).padStart(2, '0')}</b>
                </div>
              ))}
            </div>
          </div>
          <div className="overview-foot">
            <Clock3 size={16} />
            <span>
              {orders.filter((o) => o.deliveryDate === date && o.status !== 'Delivered').length}{' '}
              orders due today
            </span>
            <button aria-label="View orders due today" onClick={() => navigate('Orders')}>
              <ArrowRight size={17} />
            </button>
          </div>
        </section>
      </div>
      <section className="panel delivery-panel">
        <div className="panel-head">
          <div>
            <h2>On the cutting table</h2>
            <p>Upcoming deliveries to keep an eye on.</p>
          </div>
          <ViewAll onClick={() => navigate('Orders')} text="Manage orders" />
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ORDER</th>
                <th>CUSTOMER</th>
                <th>GARMENT</th>
                <th>DELIVERY DATE</th>
                <th>STATUS</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {due.map((o) => (
                <tr
                  key={o.id}
                  onClick={() => openOrder(o)}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') openOrder(o);
                  }}
                >
                  <td className="order-id">#{shortId(o.id).replace('ORD-', '')}</td>
                  <td>
                    <b>{customers.find((c) => c.id === o.customerId)?.name || 'Customer'}</b>
                  </td>
                  <td>
                    <span className="garment-cell">
                      <Shirt size={16} />
                      {o.garmentType}
                    </span>
                  </td>
                  <td>
                    {o.deliveryDate === date ? (
                      <span className="due-today">
                        <Clock3 size={13} />
                        Today
                      </span>
                    ) : (
                      formatDate(o.deliveryDate, { day: 'numeric', month: 'short' })
                    )}
                  </td>
                  <td>
                    <StatusBadge status={o.status} />
                  </td>
                  <td>
                    <ArrowUpRight size={16} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!due.length && (
            <Empty
              title="All caught up"
              text="Create an order to start the next perfect fit."
              action={
                <button className="text-link" onClick={addOrder}>
                  Create order
                </button>
              }
            />
          )}
        </div>
      </section>
      <footer className="workspace-footer">
        <span>
          <Scissors size={13} /> Thoughtfully made for the craft of tailoring.
        </span>
        <span>
          {demo
            ? 'Sample data · Demo workspace'
            : 'KotaLabs · Your business, beautifully organised'}
          <span className="footer-dot" />
          Kota, India
        </span>
      </footer>
    </div>
  );
}
