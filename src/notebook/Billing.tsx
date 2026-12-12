import { useHistory } from './queries';
import { useEffect, useRef, useState, useImperativeHandle, type Ref } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Field, ErrorBox } from '../components/ui';
import { CustomerPicker } from './Customers';
import { dateToday, paise, totals, money, type Customer, type Bill, type Order } from './model';
import * as api from './repository';
import { BillDocument } from './Documents';
export default function Billing({
  resetRef,
  initial,
  onFresh,
  active,
}: {
  resetRef?: Ref<{ reset: () => boolean }>;
  initial?: Customer;
  onFresh: () => void;
  active: boolean;
}) {
  const [customer, setCustomer] = useState<Customer | undefined>(initial),
    [items, setItems] = useState([{ description: 'Stitching', amount: '' }]),
    [discount, setDiscount] = useState('0'),
    [advance, setAdvance] = useState('0'),
    [date, setDate] = useState(dateToday()),
    [orderId, setOrderId] = useState(''),
    [page, setPage] = useState(0),
    [bill, setBill] = useState<Bill>(),
    [existing, setExisting] = useState(false),
    [busy, setBusy] = useState(false),
    [billBusy, setBillBusy] = useState(false),
    [error, setError] = useState('');
  function reset() {
    if (busy || billBusy) return false;
    const changed =
      customer ||
      date !== dateToday() ||
      discount !== '0' ||
      advance !== '0' ||
      items.length !== 1 ||
      items[0].amount !== '' ||
      items[0].description !== 'Stitching';
    if (!bill && changed && !confirm('Discard this unsaved bill and start a new one?'))
      return false;
    onFresh();
    return true;
  }
  useImperativeHandle(resetRef, () => ({ reset }));
  const request = useRef(crypto.randomUUID());
  const orderQuery = useHistory<Order & { bills?: Bill[] }>(
    'orders',
    customer?.id,
    page,
    active && !bill,
  );
  const orders = orderQuery.rows,
    hasMore = orderQuery.hasMore;
  useEffect(() => {
    setOrderId('');
    setPage(0);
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
          <span className="nb-eyebrow">BILLS & PAYMENTS</span>
          <h1>Create Bill</h1>
          <p>Add the work, price and payment. See how much is left to pay.</p>
        </div>
        <Button variant="secondary" disabled={busy || billBusy} onClick={() => reset()}>
          New bill
        </Button>
      </div>
      <ErrorBox error={error || orderQuery.error} />
      {bill && customer ? (
        <section className="nb-panel">
          <p role="status">
            {existing
              ? 'This order is Done. Here is its saved bill.'
              : 'Bill saved to your shop records.'}
          </p>
          <BillDocument
            bill={bill}
            person={customer}
            onBusy={setBillBusy}
            onChanged={setBill}
            onDeleted={() => {
              setBill(undefined);
              setExisting(false);
              setOrderId('');
              request.current = crypto.randomUUID();
            }}
          />
        </section>
      ) : (
        <>
          <section className="nb-panel">
            <h2>Select customer</h2>
            <CustomerPicker active={active} value={customer} onPick={setCustomer} />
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
                  const saved = await api.createBill(
                    request.current,
                    customer.id,
                    orderId || null,
                    date,
                    work,
                    d,
                    a,
                  );
                  setExisting(saved.id !== request.current);
                  setBill(saved);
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
                  <select
                    disabled={busy || orderQuery.loading || !!orderQuery.error}
                    value={orderId}
                    onChange={(e) => {
                      const selected = orders.find((o) => o.id === e.target.value);
                      const saved = selected?.bills
                        ?.slice()
                        .sort(
                          (a, b) =>
                            a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
                        )[0];
                      if (saved) {
                        setExisting(true);
                        setBill(saved);
                        setError('');
                      } else setOrderId(e.target.value);
                    }}
                  >
                    <option value="">No linked order</option>
                    {orders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.order_number} · {o.order_date}
                        {o.bills?.length ? ' · Done — View bill' : ' · Not billed'}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <p>
                Choose an order to include its saved designs. Orders marked Done already have a
                bill. Select Done to open that bill. You can still create a bill without linking an
                order.
              </p>
              {hasMore && (
                <Button
                  type="button"
                  variant="secondary"
                  loading={orderQuery.loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Load older orders
                </Button>
              )}
              <fieldset disabled={busy} className="nb-bill-items">
                <legend>Work items (up to 10)</legend>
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
                  disabled={items.length >= 10}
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
              <Button
                type="submit"
                loading={busy}
                disabled={orderQuery.loading || !!orderQuery.error}
              >
                Save bill & prepare PDF
              </Button>
            </form>
          )}
        </>
      )}
    </>
  );
}
