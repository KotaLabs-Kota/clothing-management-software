import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Field, ErrorBox } from '../components/ui';
import { CustomerPicker } from './Customers';
import { dateToday, paise, totals, money, type Customer, type Bill, type Order } from './model';
import * as api from './repository';
import { BillDocument } from './Documents';
export default function Billing({ initial, onFresh }: { initial?: Customer; onFresh: () => void }) {
  const [customer, setCustomer] = useState<Customer | undefined>(initial),
    [items, setItems] = useState([{ description: 'Stitching', amount: '' }]),
    [discount, setDiscount] = useState('0'),
    [advance, setAdvance] = useState('0'),
    [date, setDate] = useState(dateToday()),
    [orderId, setOrderId] = useState(''),
    [orders, setOrders] = useState<Order[]>([]),
    [page, setPage] = useState(0),
    [hasMore, setHasMore] = useState(false),
    [bill, setBill] = useState<Bill>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const request = useRef(crypto.randomUUID());
  useEffect(() => {
    setOrderId('');
    setOrders([]);
    setPage(0);
    if (!customer) return;
    let live = true;
    api
      .history<Order>('orders', customer.id)
      .then((o) => {
        if (live) {
          setOrders(o);
          setHasMore(o.length === 20);
        }
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [customer?.id]);
  useEffect(() => {
    if (!customer || bill) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [customer, bill]);
  let summary = { subtotal: 0, total: 0, balance: 0 };
  try {
    summary = totals(
      items.map((i) => ({ description: i.description, amount: paise(i.amount || '0') })),
      paise(discount || '0'),
      paise(advance || '0'),
    );
  } catch {
    /* Editable partial inputs are validated on submit. */
  }
  return (
    <>
      <div className="nb-heading nb-page-intro">
        <div>
          <span className="nb-eyebrow">THE FINISHING TOUCH</span>
          <h1>Create Bill</h1>
          <p>Work descriptions, prices and a clear remaining balance.</p>
        </div>
        <Button
          variant="secondary"
          onClick={() => {
            if (bill || !customer || confirm('Discard this unsaved bill and start a new one?'))
              onFresh();
          }}
        >
          New bill
        </Button>
      </div>
      <ErrorBox error={error} />
      {bill && customer ? (
        <section className="nb-panel">
          <p role="status">Bill saved to your shop records.</p>
          <BillDocument bill={bill} person={customer} />
        </section>
      ) : (
        <>
          <section className="nb-panel">
            <h2>Select customer</h2>
            <CustomerPicker value={customer} onPick={setCustomer} />
          </section>
          {customer && (
            <form
              className="nb-panel nb-form"
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                setBusy(true);
                setError('');
                try {
                  const work = items.map((i) => ({
                      description: i.description,
                      amount: paise(i.amount),
                    })),
                    d = paise(discount || '0'),
                    a = paise(advance || '0');
                  totals(work, d, a);
                  setBill(
                    await api.createBill(
                      request.current,
                      customer.id,
                      orderId || null,
                      date,
                      work,
                      d,
                      a,
                    ),
                  );
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <h2>Bill for {customer.name}</h2>
              <div className="nb-two">
                <Field label="Bill date">
                  <input
                    type="date"
                    required
                    min="1900-01-01"
                    max="2100-12-31"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </Field>
                <Field label="Link an order (optional)">
                  <select value={orderId} onChange={(e) => setOrderId(e.target.value)}>
                    <option value="">No linked order</option>
                    {orders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.order_number} · {o.order_date}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <p>
                To keep designs visible when this bill is reopened, link the order containing those
                saved designs. No linked order means no attached designs.
              </p>
              {hasMore && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={async () => {
                    try {
                      const rows = await api.history<Order>('orders', customer.id, page + 1);
                      setOrders((o) => [...o, ...rows]);
                      setPage((p) => p + 1);
                      setHasMore(rows.length === 20);
                    } catch (e) {
                      setError((e as Error).message);
                    }
                  }}
                >
                  Load older orders
                </Button>
              )}
              <fieldset disabled={busy} className="nb-bill-items">
                <legend>Work items</legend>
                {items.map((item, index) => (
                  <div className="nb-bill-item" key={index}>
                    <Field label={`Work description ${index + 1}`}>
                      <input
                        required
                        maxLength={300}
                        value={item.description}
                        onChange={(e) =>
                          setItems((rows) =>
                            rows.map((r, i) =>
                              i === index ? { ...r, description: e.target.value } : r,
                            ),
                          )
                        }
                      />
                    </Field>
                    <Field label={`Amount ${index + 1} (₹)`}>
                      <input
                        required
                        inputMode="decimal"
                        value={item.amount}
                        onChange={(e) =>
                          setItems((rows) =>
                            rows.map((r, i) =>
                              i === index ? { ...r, amount: e.target.value } : r,
                            ),
                          )
                        }
                      />
                    </Field>
                    <Button
                      type="button"
                      variant="secondary"
                      aria-label={`Remove work item ${index + 1}`}
                      disabled={items.length === 1}
                      onClick={() => setItems((rows) => rows.filter((_, i) => i !== index))}
                    >
                      <Trash2 size={20} />
                      Remove
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="secondary"
                  disabled={items.length >= 50}
                  onClick={() => setItems((rows) => [...rows, { description: '', amount: '' }])}
                >
                  <Plus size={20} />
                  Add work item
                </Button>
              </fieldset>
              <div className="nb-two">
                <Field label="Discount (₹, optional)">
                  <input
                    inputMode="decimal"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                  />
                </Field>
                <Field label="Advance payment (₹, optional)">
                  <input
                    inputMode="decimal"
                    value={advance}
                    onChange={(e) => setAdvance(e.target.value)}
                  />
                </Field>
              </div>
              <div className="nb-totals" aria-label="Bill totals">
                <span>
                  Subtotal <b>{money(summary.subtotal)}</b>
                </span>
                <span>
                  Total after discount <b>{money(summary.total)}</b>
                </span>
                <span>
                  Remaining balance <b>{money(summary.balance)}</b>
                </span>
              </div>
              <p>Bill number is generated automatically when saved. Check amounts before saving.</p>
              <Button type="submit" loading={busy}>
                Save bill & prepare PDF
              </Button>
            </form>
          )}
        </>
      )}
    </>
  );
}
