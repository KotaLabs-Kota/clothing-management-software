import { useEffect, useRef, useState } from 'react';
import { Button, ErrorBox, Field } from '../components/ui';
import { type Bill, paise, totals, money } from './model';
import * as api from './repository';

export default function EditBill({
  bill,
  onSaved,
  onCancel,
  onBusy,
}: {
  bill: Bill;
  onSaved: (bill: Bill) => void;
  onCancel: () => void;
  onBusy: (busy: boolean) => void;
}) {
  const [items, setItems] = useState(
      bill.bill_items.map((i) => ({
        description: i.description,
        amount: (i.amount / 100).toFixed(2),
      })),
    ),
    [date, setDate] = useState(bill.bill_date),
    [discount, setDiscount] = useState((bill.discount / 100).toFixed(2)),
    [advance, setAdvance] = useState((bill.advance_amount / 100).toFixed(2)),
    [busy, setBusy] = useState(false),
    [locked, setLocked] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  const change = useRef(crypto.randomUUID()),
    processing = useRef(false);
  const work = () => items.map((i) => ({ description: i.description, amount: paise(i.amount) }));
  let total = '';
  try {
    const value = totals(work(), paise(discount), paise(advance));
    total = `Total ${money(value.total)} · Balance ${money(value.balance)}`;
  } catch {
    /* Partial editable input. */
  }
  return (
    <form
      className="nb-form"
      aria-label="Edit saved bill"
      onSubmit={async (e) => {
        e.preventDefault();
        if (processing.current) return;
        setError('');
        let rows;
        try {
          rows = work();
          totals(rows, paise(discount), paise(advance));
        } catch (e) {
          setError((e as Error).message);
          return;
        }
        processing.current = true;
        setBusy(true);
        onBusy(true);
        setLocked(true);
        try {
          onSaved(
            await api.updateBill(bill, change.current, date, rows, paise(discount), paise(advance)),
          );
        } catch (e) {
          setError((e as Error).message);
        } finally {
          processing.current = false;
          setBusy(false);
          onBusy(false);
        }
      }}
    >
      <h3>Edit {bill.bill_number}</h3>
      <p>
        Save changes replaces this bill. Its number, customer and linked order stay the same.
        Earlier versions are not kept.
      </p>
      <ErrorBox error={error} />
      <fieldset disabled={busy || locked} className="nb-form">
        <Field label="Bill date">
          <input
            type="date"
            value={date}
            min="1900-01-01"
            max="2100-12-31"
            required
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        {items.map((item, index) => (
          <div className="nb-bill-row" key={index}>
            <Field label={`Work description ${index + 1}`}>
              <input
                required
                maxLength={300}
                value={item.description}
                onChange={(e) =>
                  setItems((rows) =>
                    rows.map((r, i) => (i === index ? { ...r, description: e.target.value } : r)),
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
                    rows.map((r, i) => (i === index ? { ...r, amount: e.target.value } : r)),
                  )
                }
              />
            </Field>
            <Button
              type="button"
              variant="secondary"
              disabled={items.length === 1}
              aria-label={`Remove work item ${index + 1}`}
              onClick={() => setItems((rows) => rows.filter((_, i) => i !== index))}
            >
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
          Add work item
        </Button>
        <Field label="Discount (₹, optional)">
          <input
            inputMode="decimal"
            value={discount}
            onChange={(e) => setDiscount(e.target.value)}
          />
        </Field>
        <Field label="Advance payment (₹, optional)">
          <input inputMode="decimal" value={advance} onChange={(e) => setAdvance(e.target.value)} />
        </Field>
      </fieldset>
      <p role="status">{total}</p>
      {locked && !busy && (
        <p>
          The save may have reached the server. Retry the same details, or cancel and reopen the
          bill to check before changing it again.
        </p>
      )}
      <div className="nb-actions">
        <Button type="submit" loading={busy}>
          Save changes
        </Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
