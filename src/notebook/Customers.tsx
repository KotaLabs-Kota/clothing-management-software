import { useEffect, useRef, useState } from 'react';
import { Search, Plus, ArrowLeft, Camera, Edit2, Trash2 } from 'lucide-react';
import { Button, Modal, Field, ErrorBox } from '../components/ui';
import type { Customer, Measurement, Order, Bill } from './model';
import { money } from './model';
import * as api from './repository';
import { PhotoCard, PhotoCapture, PhotoView } from './Photos';
import { BillDocument } from './Documents';
export function CustomerForm({
  customer,
  onClose,
  onSaved,
}: {
  customer?: Customer;
  onClose: () => void;
  onSaved: (c: Customer) => void;
}) {
  const [name, setName] = useState(customer?.name || ''),
    [phone, setPhone] = useState(customer?.phone || ''),
    [address, setAddress] = useState(customer?.address || ''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [found, setFound] = useState<Customer>();
  const dirty =
    name !== (customer?.name || '') ||
    phone !== (customer?.phone || '') ||
    address !== (customer?.address || '');
  const close = () => {
    if (!busy && (!dirty || confirm('Discard unsaved customer details?'))) onClose();
  };
  return (
    <Modal title={customer ? 'Edit customer' : 'Add customer'} onClose={close}>
      <form
        className="nb-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setError('');
          try {
            const result = await api.saveCustomer({ name, phone, address }, customer?.id);
            if (result.duplicate) setFound(result.customer);
            else onSaved(result.customer);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <ErrorBox error={error} />
        {found && (
          <div className="nb-notice">
            <p>
              This mobile number already belongs to {found.name}. A duplicate customer has not been
              created.
            </p>
            <Button type="button" onClick={() => onSaved(found)}>
              Open existing customer
            </Button>
          </div>
        )}
        <Field label="Full name">
          <input
            required
            maxLength={120}
            autoComplete="name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setFound(undefined);
            }}
          />
        </Field>
        <Field label="Mobile number">
          <input
            required
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={18}
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              setFound(undefined);
            }}
          />
        </Field>
        <Field label="Address (optional)">
          <textarea
            rows={2}
            maxLength={500}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
        </Field>
        <div className="nb-actions">
          <Button type="submit" loading={busy}>
            Save customer
          </Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={close}>
            Cancel
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function CustomerPicker({
  value,
  onPick,
  onOpen,
}: {
  value?: Customer;
  onPick: (c: Customer) => void;
  onOpen?: (c: Customer) => void;
}) {
  const [query, setQuery] = useState(''),
    [rows, setRows] = useState<Customer[]>([]),
    [page, setPage] = useState(0),
    [count, setCount] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [add, setAdd] = useState(false);
  const request = useRef(0);
  useEffect(() => {
    const current = ++request.current;
    if (api.configured) setBusy(true);
    const timer = setTimeout(() => {
      if (!api.configured) return;
      setBusy(true);
      setError('');
      api
        .customers(query, page)
        .then((r) => {
          if (current === request.current) {
            setRows(r.rows);
            setCount(r.count);
          }
        })
        .catch((e) => {
          if (current === request.current) setError(e.message);
        })
        .finally(() => {
          if (current === request.current) setBusy(false);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      request.current++;
    };
  }, [query, page]);
  return (
    <div className="nb-picker">
      <div className="nb-search">
        <Search size={22} />
        <input
          aria-label="Search customers by name or mobile"
          placeholder="Search name or mobile number"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
        />
        <Button onClick={() => setAdd(true)}>
          <Plus size={20} />
          Add customer
        </Button>
      </div>
      {value && (
        <div className="nb-notice">
          Selected: <b>{value.name}</b> · {value.phone}
        </div>
      )}
      <ErrorBox error={error} />
      {busy && <p role="status">Finding customers…</p>}
      <div className="nb-customer-list">
        {rows.map((c) => (
          <div className="nb-customer-row" key={c.id}>
            <button onClick={() => onPick(c)}>
              <b>{c.name}</b>
              <span>
                {c.phone} · {c.customer_code}
              </span>
            </button>
            {onOpen && (
              <Button variant="secondary" onClick={() => onOpen(c)}>
                View details
              </Button>
            )}
          </div>
        ))}
      </div>
      {!rows.length && !busy && !error && <p>No customers found. Add a customer to start.</p>}
      {count > 25 && (
        <div className="nb-actions">
          <Button
            variant="secondary"
            disabled={!page || busy}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </Button>
          <span>
            {page * 25 + 1}–{Math.min(count, (page + 1) * 25)} of {count}
          </span>
          <Button
            variant="secondary"
            disabled={(page + 1) * 25 >= count || busy}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      )}
      {add && (
        <CustomerForm
          onClose={() => setAdd(false)}
          onSaved={(c) => {
            setAdd(false);
            onPick(c);
          }}
        />
      )}
    </div>
  );
}
export function CustomerDetail({
  customer,
  onBack,
  onChange,
  onOrder,
  onBill,
}: {
  customer: Customer;
  onBack: () => void;
  onChange: (c: Customer) => void;
  onOrder: (c: Customer) => void;
  onBill: (c: Customer) => void;
}) {
  const [tab, setTab] = useState('Measurement photos'),
    [photos, setPhotos] = useState<Measurement[]>([]),
    [orders, setOrders] = useState<Order[]>([]),
    [bills, setBills] = useState<Bill[]>([]),
    [photo, setPhoto] = useState<Measurement>(),
    [bill, setBill] = useState<Bill>(),
    [capture, setCapture] = useState(false),
    [edit, setEdit] = useState(false),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false),
    [photoPage, setPhotoPage] = useState(0),
    [orderPage, setOrderPage] = useState(0),
    [billPage, setBillPage] = useState(0),
    [more, setMore] = useState({ photos: true, orders: true, bills: true });
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    Promise.all([
      api.history<Measurement>('measurements', customer.id),
      api.history<Order>('orders', customer.id),
      api.history<Bill>('bills', customer.id),
    ])
      .then(([p, o, b]) => {
        if (live) {
          setPhotos(p);
          setOrders(o);
          setBills(b);
          setMore({ photos: p.length === 20, orders: o.length === 20, bills: b.length === 20 });
        }
      })
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [customer.id]);
  async function loadMore() {
    setLoading(true);
    try {
      if (tab === 'Measurement photos') {
        const result = await api.history<Measurement>('measurements', customer.id, photoPage + 1);
        setPhotoPage((p) => p + 1);
        setPhotos((p) => [...p, ...result]);
        setMore((m) => ({ ...m, photos: result.length === 20 }));
      } else if (tab === 'Orders') {
        const result = await api.history<Order>('orders', customer.id, orderPage + 1);
        setOrderPage((p) => p + 1);
        setOrders((p) => [...p, ...result]);
        setMore((m) => ({ ...m, orders: result.length === 20 }));
      } else {
        const result = await api.history<Bill>('bills', customer.id, billPage + 1);
        setBillPage((p) => p + 1);
        setBills((p) => [...p, ...result]);
        setMore((m) => ({ ...m, bills: result.length === 20 }));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <Button variant="secondary" onClick={onBack}>
        <ArrowLeft size={20} />
        Customers
      </Button>
      <section className="nb-panel">
        <div className="nb-heading">
          <div>
            <h1>{customer.name}</h1>
            <p>
              {customer.customer_code} · {customer.phone}
            </p>
            <p>
              {customer.address || 'No address added'} · Added {customer.created_at.slice(0, 10)}
            </p>
            {customer.deleted_at && <b>Archived customer · history retained</b>}
          </div>
          {!customer.deleted_at && (
            <div className="nb-actions">
              <Button variant="secondary" onClick={() => setEdit(true)}>
                <Edit2 size={19} />
                Edit customer
              </Button>
              <Button
                variant="danger"
                loading={loading}
                onClick={async () => {
                  if (
                    !confirm(
                      'Delete this customer from the active list? Existing measurement photographs, orders and bills will be retained. This mobile number stays reserved.',
                    )
                  )
                    return;
                  setLoading(true);
                  try {
                    await api.archiveCustomer(customer.id);
                    onBack();
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setLoading(false);
                  }
                }}
              >
                <Trash2 size={19} />
                Delete customer
              </Button>
            </div>
          )}
        </div>
        {!customer.deleted_at && (
          <div className="nb-actions">
            <Button onClick={() => onOrder(customer)}>New order</Button>
            <Button variant="secondary" onClick={() => onBill(customer)}>
              Create bill
            </Button>
          </div>
        )}
      </section>
      <ErrorBox error={error} />
      <section className="nb-panel">
        <div className="nb-tabs">
          {['Measurement photos', 'Orders', 'Bills'].map((t) => (
            <Button key={t} variant={tab === t ? 'primary' : 'secondary'} onClick={() => setTab(t)}>
              {t}
            </Button>
          ))}
        </div>
        {loading && <p>Loading history…</p>}
        {tab === 'Measurement photos' ? (
          <>
            <div className="nb-heading">
              <h2>Measurement photograph history</h2>
              {!customer.deleted_at && (
                <Button onClick={() => setCapture(true)}>
                  <Camera size={20} />
                  Add measurement photo
                </Button>
              )}
            </div>
            <p>Each notebook page is kept as a separate dated entry.</p>
            <div className="nb-photo-grid">
              {photos.map((p) => (
                <PhotoCard key={p.id} photo={p} onClick={() => setPhoto(p)} />
              ))}
            </div>
            {!photos.length && !loading && <p>No measurement photographs yet.</p>}
          </>
        ) : tab === 'Orders' ? (
          <div className="nb-history">
            {orders.map((o) => (
              <article key={o.id}>
                <h3>
                  {o.order_number} · {o.order_date}
                </h3>
                <p className="nb-prewrap">{o.instructions || 'No extra instructions'}</p>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setPhoto(
                      photos.find((p) => p.id === o.measurement_id) ||
                        ({
                          id: o.measurement_id,
                          measurement_date: o.order_date,
                          notes: 'Photograph selected for this order',
                        } as Measurement),
                    );
                  }}
                >
                  View measurement photo
                </Button>
              </article>
            ))}
            {!orders.length && !loading && <p>No previous orders.</p>}
          </div>
        ) : (
          <div className="nb-history">
            {bills.map((b) => (
              <article key={b.id}>
                <h3>
                  {b.bill_number} · {b.bill_date}
                </h3>
                <p>
                  Total {money(b.total_amount)} · Advance {money(b.advance_amount)} · Balance{' '}
                  {money(b.balance_amount)}
                </p>
                <Button variant="secondary" onClick={() => setBill(b)}>
                  View / share bill
                </Button>
              </article>
            ))}
            {!bills.length && !loading && <p>No previous bills.</p>}
          </div>
        )}
        {more[tab === 'Measurement photos' ? 'photos' : tab === 'Orders' ? 'orders' : 'bills'] && (
          <Button variant="secondary" loading={loading} onClick={() => void loadMore()}>
            Load older {tab.toLowerCase()}
          </Button>
        )}
      </section>
      {capture && (
        <PhotoCapture
          customerId={customer.id}
          onClose={() => setCapture(false)}
          onSaved={(p) => {
            setPhotos((rows) => [p, ...rows.filter((r) => r.id !== p.id)]);
            setCapture(false);
          }}
        />
      )}
      {photo && <PhotoView photo={photo} onClose={() => setPhoto(undefined)} />}{' '}
      {edit && (
        <CustomerForm
          customer={customer}
          onClose={() => setEdit(false)}
          onSaved={(c) => {
            setEdit(false);
            onChange(c);
          }}
        />
      )}
      {bill && (
        <Modal title="Customer bill" wide onClose={() => setBill(undefined)}>
          <BillDocument bill={bill} person={customer} />
        </Modal>
      )}
    </>
  );
}
