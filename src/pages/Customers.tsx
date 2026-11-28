import { shortId } from '../types';
import { useState } from 'react';
import {
  Plus,
  ArrowUpRight,
  Phone,
  MapPin,
  Pencil,
  Ruler,
  ShoppingBag,
  MessageCircle,
  Copy,
  History,
  Users,
  Download,
} from 'lucide-react';
import { useStore } from '../store';
import { formatDate, displayId, type Customer, type Measurement, type Order } from '../types';
import { Avatar, Button, SearchBox, Pagination, Empty, Modal, StatusBadge } from '../components/ui';
import {
  CustomerForm,
  MeasurementForm,
  OrderForm,
  ShareDialog,
  downloadBlob,
} from '../components/forms';
import BillViewer from '../components/BillViewer';
export default function Customers({
  onOpen,
  onAdd,
  initialSearch = '',
}: {
  onOpen: (c: Customer) => void;
  onAdd: () => void;
  initialSearch?: string;
}) {
  const { data, customerById } = useStore();
  const [search, setSearch] = useState(initialSearch),
    [page, setPage] = useState(1);
  const filtered = data.customers
    .filter((c) =>
      `${c.name.toLowerCase()} ${c.phone} ${c.id.toLowerCase()} ${displayId(c.id).toLowerCase()}`.includes(
        search.toLowerCase(),
      ),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <div className="page-enter">
      <div className="page-title-row">
        <div className="eyebrow">PEOPLE, NOT JUST RECORDS</div>
      </div>
      <div className="page-heading">
        <div>
          <h1>
            Your customers<span className="blue-dot">.</span>
          </h1>
          <p>Every preference, every measurement, every visit — remembered.</p>
        </div>
        <Button onClick={onAdd}>
          <Plus size={18} />
          Add customer
        </Button>
      </div>
      <div className="panel">
        <div className="list-toolbar">
          <SearchBox
            value={search}
            onChange={(s) => {
              setSearch(s);
              setPage(1);
            }}
            placeholder="Search name, mobile or customer ID…"
          />
          <span className="toolbar-count">
            <Users size={16} />
            {filtered.length} customers
          </span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>CUSTOMER</th>
                <th>MOBILE</th>
                <th>ADDRESS</th>
                <th>MEASUREMENTS</th>
                <th>ADDED ON</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.slice((page - 1) * 8, page * 8).map((c, i) => (
                <tr
                  key={c.id}
                  onClick={() => onOpen(c)}
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && onOpen(c)}
                >
                  <td>
                    <div className="person-cell">
                      <Avatar name={c.name} index={i} />
                      <span>
                        <b>{c.name}</b>
                        <small>{displayId(c.id)}</small>
                      </span>
                    </div>
                  </td>
                  <td>{c.phone}</td>
                  <td className="address-cell">{c.address || '—'}</td>
                  <td>
                    <span className="subtle-pill">
                      <Ruler size={13} />
                      {data.measurements.filter((m) => m.customerId === c.id).length} records
                    </span>
                  </td>
                  <td>{formatDate(c.createdAt)}</td>
                  <td>
                    <ArrowUpRight size={17} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filtered.length && (
            <Empty
              title={search ? 'No customers found' : 'Meet your first customer'}
              text={
                search
                  ? 'Try a different name or mobile number.'
                  : 'Add a customer to start their digital tailoring history.'
              }
              action={
                !search && (
                  <Button onClick={onAdd}>
                    <Plus size={16} />
                    Add customer
                  </Button>
                )
              }
            />
          )}
        </div>
        <Pagination page={page} total={filtered.length} onChange={setPage} />
      </div>
      <div className="bottom-hint">
        <History size={15} />
        Customer histories stay together, even as their style changes.
      </div>
    </div>
  );
}
export function CustomerDetail({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const { data, customerById } = useStore();
  const c = data.customers.find((c) => c.id === customer.id) || customer;
  const [tab, setTab] = useState('Measurements'),
    [edit, setEdit] = useState(false),
    [measure, setMeasure] = useState(false),
    [previous, setPrevious] = useState<Measurement>(),
    [order, setOrder] = useState(false),
    [editOrder, setEditOrder] = useState<Order>(),
    [share, setShare] = useState<Measurement>(),
    [bill, setBill] = useState<string>();
  const measurements = data.measurements
      .filter((m) => m.customerId === c.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    orders = data.orders
      .filter((o) => o.customerId === c.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <>
      <Modal
        title="Customer profile"
        subtitle={`${displayId(c.id)} · Customer since ${formatDate(c.createdAt)}`}
        onClose={onClose}
        wide
      >
        <div className="form-body">
          <div className="profile-top">
            <Avatar name={c.name} />
            <div>
              <h2>{c.name}</h2>
              <p>
                <Phone size={14} />
                {c.phone}
              </p>
              {c.address && (
                <p>
                  <MapPin size={14} />
                  {c.address}
                </p>
              )}
            </div>
            <Button variant="secondary" onClick={() => setEdit(true)}>
              <Pencil size={15} />
              Edit
            </Button>
          </div>
          {c.notes && <div className="notice">{c.notes}</div>}
          <div className="profile-actions">
            <Button
              onClick={() => {
                setPrevious(undefined);
                setMeasure(true);
              }}
            >
              <Plus size={16} />
              Measurements
            </Button>
            <Button variant="secondary" onClick={() => setOrder(true)}>
              <ShoppingBag size={16} />
              New order
            </Button>
          </div>
          <div className="tabs">
            {['Measurements', 'Orders'].map((t) => (
              <button className={tab === t ? 'active' : ''} onClick={() => setTab(t)} key={t}>
                {t} <span>{t === 'Measurements' ? measurements.length : orders.length}</span>
              </button>
            ))}
          </div>
          {tab === 'Measurements' ? (
            <div className="history-list">
              {measurements.map((m) => (
                <div className="measurement-history" key={m.id}>
                  <div className="history-header">
                    <span className="quick-icon blue">
                      <Ruler size={19} />
                    </span>
                    <div>
                      <h3>
                        {m.garmentType}
                        <span className="subtle-pill">
                          {m.unit === 'in' ? 'Inches' : 'Centimetres'}
                        </span>
                      </h3>
                      <p>
                        {formatDate(m.date)} · {shortId(m.id)}
                        {m.previousId ? ' · Revised version' : ''}
                      </p>
                    </div>
                    <button
                      aria-label="Share measurements"
                      className="icon-btn"
                      onClick={() => setShare(m)}
                    >
                      <MessageCircle size={19} />
                    </button>
                    <button
                      aria-label="Copy and revise measurements"
                      className="icon-btn"
                      onClick={() => {
                        setPrevious(m);
                        setMeasure(true);
                      }}
                    >
                      <Copy size={18} />
                    </button>
                  </div>
                  <div className="measurement-values">
                    {m.fields
                      .filter((f) => f.value)
                      .map((f, i) => (
                        <span key={i}>
                          {f.label}
                          <b>
                            {f.value}
                            <small>{m.unit}</small>
                          </b>
                        </span>
                      ))}
                  </div>
                  {m.notes && <p className="history-note">{m.notes}</p>}
                  {m.billId && (
                    <button
                      className="text-link"
                      style={{ margin: '0 15px 10px' }}
                      onClick={() => setBill(m.billId)}
                    >
                      View original bill
                      <ArrowUpRight size={14} />
                    </button>
                  )}
                </div>
              ))}
              {!measurements.length && (
                <Empty
                  title="The first fit starts here"
                  text="Add measurements to build this customer’s history."
                />
              )}
            </div>
          ) : (
            <div className="history-list">
              {orders.map((o) => (
                <button className="order-history" key={o.id} onClick={() => setEditOrder(o)}>
                  <span className="quick-icon blue">
                    <ShoppingBag size={20} />
                  </span>
                  <div>
                    <h3>
                      {o.garmentType} · {shortId(o.id)}
                    </h3>
                    <p>Delivery {formatDate(o.deliveryDate)}</p>
                  </div>
                  <StatusBadge status={o.status} />
                  <ArrowUpRight size={16} />
                </button>
              ))}
              {!orders.length && (
                <Empty
                  title="No orders yet"
                  text="Create an order using a saved measurement record."
                />
              )}
            </div>
          )}
        </div>
      </Modal>
      {edit && <CustomerForm customer={c} onClose={() => setEdit(false)} />}
      {measure && (
        <MeasurementForm customerId={c.id} previous={previous} onClose={() => setMeasure(false)} />
      )}
      {order && <OrderForm customerId={c.id} onClose={() => setOrder(false)} />}
      {editOrder && <OrderForm order={editOrder} onClose={() => setEditOrder(undefined)} />}
      {share && <ShareDialog measurement={share} onClose={() => setShare(undefined)} />}
      {bill && <BillViewer id={bill} onClose={() => setBill(undefined)} />}
    </>
  );
}
export function Measurements() {
  const { data, customerById } = useStore();
  const [search, setSearch] = useState(''),
    [page, setPage] = useState(1),
    [add, setAdd] = useState(false),
    [previous, setPrevious] = useState<Measurement>(),
    [share, setShare] = useState<Measurement>();
  const filtered = data.measurements
    .filter((m) =>
      `${customerById.get(m.customerId || '')?.name} ${customerById.get(m.customerId || '')?.phone} ${m.garmentType}`
        .toLowerCase()
        .includes(search.toLowerCase()),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <div className="page-enter">
      <div className="eyebrow">THE FOUNDATION OF A PERFECT FIT</div>
      <div className="page-heading">
        <div>
          <h1>
            Measurements<span className="blue-dot">.</span>
          </h1>
          <p>Precise details. A history that never gets lost.</p>
        </div>
        <Button
          onClick={() => {
            setPrevious(undefined);
            setAdd(true);
          }}
        >
          <Plus size={18} />
          New measurements
        </Button>
      </div>
      <div className="panel">
        <div className="list-toolbar">
          <SearchBox
            value={search}
            onChange={(s) => {
              setSearch(s);
              setPage(1);
            }}
            placeholder="Search customer, mobile or garment…"
          />
          <span className="toolbar-count">{filtered.length} records</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>CUSTOMER</th>
                <th>GARMENT</th>
                <th>DATE</th>
                <th>MEASUREMENTS</th>
                <th>SOURCE</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice((page - 1) * 8, page * 8).map((m, i) => {
                const c = customerById.get(m.customerId || '');
                return (
                  <tr key={m.id}>
                    <td>
                      <div className="person-cell">
                        <Avatar name={c?.name || '?'} index={i} />
                        <span>
                          <b>{c?.name}</b>
                          <small>{shortId(m.id)}</small>
                        </span>
                      </div>
                    </td>
                    <td>
                      <b>{m.garmentType}</b>
                      <small className="block muted">
                        {m.unit === 'in' ? 'Inches' : 'Centimetres'}
                      </small>
                    </td>
                    <td>{formatDate(m.date)}</td>
                    <td>
                      <div className="mini-values">
                        {m.fields
                          .filter((f) => f.value)
                          .slice(0, 3)
                          .map((f, i) => (
                            <span key={i}>
                              {f.label} <b>{f.value}</b>
                            </span>
                          ))}
                        <small>
                          +{Math.max(0, m.fields.filter((f) => f.value).length - 3)} more
                        </small>
                      </div>
                    </td>
                    <td>
                      <span className="subtle-pill">
                        {m.source === 'bill' ? 'Scanned bill' : 'Manual'}
                      </span>
                    </td>
                    <td>
                      <div className="inline-actions">
                        <button
                          title="Copy / revise as a new record"
                          aria-label="Revise measurements"
                          className="icon-btn"
                          onClick={() => {
                            setPrevious(m);
                            setAdd(true);
                          }}
                        >
                          <Copy size={17} />
                        </button>
                        <button
                          aria-label="Share measurements"
                          title="Send to tailor"
                          className="icon-btn"
                          onClick={() => setShare(m)}
                        >
                          <MessageCircle size={18} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!filtered.length && (
            <Empty
              title="No measurements yet"
              text="Add a customer’s measurements or scan an old bill."
            />
          )}
        </div>
        <Pagination page={page} total={filtered.length} onChange={setPage} />
      </div>
      <div className="bottom-hint">
        <History size={15} />
        Revisions are saved as new versions. Historical records are never overwritten.
      </div>
      {add && <MeasurementForm previous={previous} onClose={() => setAdd(false)} />}
      {share && <ShareDialog measurement={share} onClose={() => setShare(undefined)} />}
    </div>
  );
}
