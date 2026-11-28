import { shortId } from '../types';
import { useState } from 'react';
import {
  Plus,
  ShoppingBag,
  Clock3,
  CircleCheck,
  MessageCircle,
  ArrowUpRight,
  Scissors,
  Phone,
  Pencil,
} from 'lucide-react';
import { useStore } from '../store';
import { statuses, formatDate, type Order, type Tailor } from '../types';
import { Avatar, Button, SearchBox, Pagination, Empty, StatusBadge } from '../components/ui';
import { OrderForm, ShareDialog, TailorForm } from '../components/forms';
export default function Orders({
  onOpen,
  onAdd,
}: {
  onOpen: (o: Order) => void;
  onAdd: () => void;
}) {
  const { data, customerById, save, toast } = useStore();
  const [search, setSearch] = useState(''),
    [filter, setFilter] = useState('All orders'),
    [page, setPage] = useState(1),
    [share, setShare] = useState<Order>();
  const filtered = data.orders
    .filter(
      (o) =>
        (filter === 'All orders' || o.status === filter) &&
        `${shortId(o.id)} ${customerById.get(o.customerId || '')?.name} ${o.garmentType}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <div className="page-enter">
      <div className="eyebrow">FROM FIRST STITCH TO FINAL FIT</div>
      <div className="page-heading">
        <div>
          <h1>
            Your orders<span className="blue-dot">.</span>
          </h1>
          <p>A little clarity at every stage of the craft.</p>
        </div>
        <Button onClick={onAdd}>
          <Plus size={18} />
          Create order
        </Button>
      </div>
      <div className="small-metrics">
        {[
          { label: 'All orders', value: data.orders.length, icon: ShoppingBag },
          {
            label: 'In the works',
            value: data.orders.filter((o) => !['Ready', 'Delivered'].includes(o.status)).length,
            icon: Scissors,
          },
          {
            label: 'Ready for delivery',
            value: data.orders.filter((o) => o.status === 'Ready').length,
            icon: CircleCheck,
          },
        ].map((m, i) => (
          <div key={m.label}>
            <span className={`quick-icon ${i === 2 ? 'green' : 'blue'}`}>
              <m.icon size={21} />
            </span>
            <span>
              {m.label}
              <strong>{m.value}</strong>
            </span>
          </div>
        ))}
      </div>
      <div className="panel">
        <div className="list-toolbar">
          <SearchBox
            value={search}
            onChange={(s) => {
              setSearch(s);
              setPage(1);
            }}
            placeholder="Search order, customer or garment…"
          />
          <select
            aria-label="Filter order status"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(1);
            }}
          >
            <option>All orders</option>
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ORDER / CUSTOMER</th>
                <th>GARMENT</th>
                <th>TAILOR</th>
                <th>DELIVERY</th>
                <th>STATUS</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice((page - 1) * 8, page * 8).map((o, i) => {
                const c = customerById.get(o.customerId || '');
                return (
                  <tr key={o.id}>
                    <td>
                      <div className="person-cell">
                        <Avatar name={c?.name || '?'} index={i} />
                        <span>
                          <b>{c?.name}</b>
                          <small>{shortId(o.id)}</small>
                        </span>
                      </div>
                    </td>
                    <td>{o.garmentType}</td>
                    <td>
                      {data.tailors.find((t) => t.id === o.tailorId)?.name || (
                        <span className="muted">Unassigned</span>
                      )}
                    </td>
                    <td>{formatDate(o.deliveryDate)}</td>
                    <td>
                      <select
                        className="status-select"
                        aria-label={`Status for ${shortId(o.id)}`}
                        value={o.status}
                        onChange={async (e) => {
                          try {
                            await save('orders', {
                              ...o,
                              status: e.target.value as Order['status'],
                            });
                            toast('Order status updated');
                          } catch (e) {
                            toast((e as Error).message, 'error');
                          }
                        }}
                      >
                        {statuses.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <div className="inline-actions">
                        <button
                          className="icon-btn"
                          aria-label={`Send ${shortId(o.id)} to tailor`}
                          onClick={() => setShare(o)}
                        >
                          <MessageCircle size={18} />
                        </button>
                        <button
                          className="icon-btn"
                          aria-label={`Edit ${shortId(o.id)}`}
                          onClick={() => onOpen(o)}
                        >
                          <ArrowUpRight size={18} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!filtered.length && (
            <Empty title="No orders found" text="Create an order or try a different filter." />
          )}
        </div>
        <Pagination page={page} total={filtered.length} onChange={setPage} />
      </div>
      {share && <ShareDialog order={share} onClose={() => setShare(undefined)} />}
    </div>
  );
}
export function Tailors() {
  const { data, customerById } = useStore();
  const [search, setSearch] = useState(''),
    [add, setAdd] = useState(false),
    [edit, setEdit] = useState<Tailor>();
  const filtered = data.tailors.filter((t) =>
    `${t.name} ${t.phone} ${t.specialty}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <div className="page-enter">
      <div className="eyebrow">THE PEOPLE BEHIND THE PERFECT FIT</div>
      <div className="page-heading">
        <div>
          <h1>
            Your tailoring team<span className="blue-dot">.</span>
          </h1>
          <p>Trusted hands. Beautiful work. Connected effortlessly.</p>
        </div>
        <Button
          onClick={() => {
            setEdit(undefined);
            setAdd(true);
          }}
        >
          <Plus size={18} />
          Add tailor
        </Button>
      </div>
      <div className="standalone-search">
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder="Search tailor, specialty or mobile…"
        />
      </div>
      <div className="tailor-grid">
        {filtered.map((t, i) => (
          <div className="panel tailor-card" key={t.id}>
            <div className="tailor-card-top">
              <Avatar name={t.name} index={i} />
              <button
                aria-label={`Edit ${t.name}`}
                className="icon-btn"
                onClick={() => {
                  setEdit(t);
                  setAdd(true);
                }}
              >
                <Pencil size={17} />
              </button>
            </div>
            <h2>{t.name}</h2>
            <p>{t.specialty || 'Tailoring specialist'}</p>
            <span className="contact-line">
              <Phone size={15} />
              +91 {t.phone}
            </span>
            <div className="tailor-stats">
              <span>
                <b>
                  {
                    data.orders.filter((o) => o.tailorId === t.id && o.status !== 'Delivered')
                      .length
                  }
                </b>
                Active orders
              </span>
              <span>
                <b>
                  {
                    data.orders.filter((o) => o.tailorId === t.id && o.status === 'Delivered')
                      .length
                  }
                </b>
                Delivered
              </span>
            </div>
            <Button
              className="full"
              variant="secondary"
              onClick={() =>
                window.open(`https://wa.me/91${t.phone}`, '_blank', 'noopener,noreferrer')
              }
            >
              <MessageCircle size={17} />
              Open WhatsApp
              <ArrowUpRight size={15} />
            </Button>
          </div>
        ))}
      </div>
      {!filtered.length && (
        <div className="panel">
          <Empty
            title="Your team starts here"
            text="Save tailor contacts for quick WhatsApp handoffs."
          />
        </div>
      )}
      {add && <TailorForm tailor={edit} onClose={() => setAdd(false)} />}
    </div>
  );
}
