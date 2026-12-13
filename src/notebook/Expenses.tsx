import { useQuery } from '@tanstack/react-query';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Button, ErrorBox, Field, Modal } from '../components/ui';
import { dateToday, money, type Expense } from './model';
import * as api from './repository';

export default function Expenses({
  resetRef,
  active,
}: {
  resetRef: Ref<{ reset: () => boolean }>;
  active: boolean;
}) {
  const [date, setDate] = useState(dateToday()),
    [amount, setAmount] = useState(''),
    [note, setNote] = useState('');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [saved, setSaved] = useState(false),
    [page, setPage] = useState(0);
  const [deleting, setDeleting] = useState<Expense>(),
    [deleteBusy, setDeleteBusy] = useState(false),
    [deleteError, setDeleteError] = useState(''),
    [deleted, setDeleted] = useState(false),
    [editing, setEditing] = useState<Expense>(),
    [editAmount, setEditAmount] = useState(''),
    [editBusy, setEditBusy] = useState(false),
    [editError, setEditError] = useState(''),
    [updated, setUpdated] = useState(false);
  const request = useRef(crypto.randomUUID());
  const editDirty = !!editing && editAmount !== (editing.amount / 100).toFixed(2);
  const dirty = !!amount || !!note || date !== dateToday() || editDirty;
  function closeEdit() {
    if (!editBusy) {
      setEditing(undefined);
      setEditError('');
    }
  }
  const list = useQuery({ ...api.expenseOptions(page), enabled: active });
  const finance = useQuery({ ...api.financeOptions(), enabled: active });
  useEffect(() => {
    if (!dirty && !deleteBusy) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, deleteBusy]);
  useImperativeHandle(resetRef, () => ({
    reset() {
      if (busy || editBusy || deleteBusy || (dirty && !confirm('Discard this unsaved expense?')))
        return false;
      setDeleting(undefined);
      setDeleteError('');
      setDeleted(false);
      setDate(dateToday());
      setAmount('');
      setNote('');
      setPage(0);
      setError('');
      setSaved(false);
      setEditing(undefined);
      setEditError('');
      setUpdated(false);
      request.current = crypto.randomUUID();
      return true;
    },
  }));
  return (
    <>
      <div className="nb-page-intro">
        <span className="nb-eyebrow">YOUR SHOP SPENDING</span>
        <h1>Daily expenses</h1>
        <p>Add what you spend. See each month’s total below.</p>
      </div>
      <section className="nb-panel">
        <h2>Add expense</h2>
        <form
          className="nb-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            setBusy(true);
            setError('');
            setSaved(false);
            setUpdated(false);
            try {
              await api.saveExpense(request.current, date, amount, note);
              request.current = crypto.randomUUID();
              setDate(dateToday());
              setAmount('');
              setNote('');
              setSaved(true);
              setPage(0);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy || !!editing || !!deleting} className="nb-form">
            <div className="nb-two">
              <Field label="Expense date">
                <input
                  type="date"
                  required
                  min="1900-01-01"
                  max="2100-12-31"
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setSaved(false);
                  }}
                />
              </Field>
              <Field label="Expense amount (₹)">
                <input
                  required
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setSaved(false);
                  }}
                />
              </Field>
            </div>
            <Field label="Note (optional)">
              <textarea
                rows={2}
                maxLength={1000}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  setSaved(false);
                }}
              />
            </Field>
            <Button type="submit" loading={busy}>
              Save expense
            </Button>
          </fieldset>
          <ErrorBox error={error} />
          {saved && <p role="status">Expense saved.</p>}
        </form>
      </section>
      <section className="nb-panel">
        <h2>Saved expenses</h2>
        {updated && <p role="status">Expense amount updated.</p>}
        {deleted && <p role="status">Expense deleted.</p>}
        <ErrorBox error={list.error?.message || ''} />
        {list.isPending && <p>Loading expenses…</p>}
        {list.isError && (
          <Button variant="secondary" onClick={() => void list.refetch()}>
            Retry expenses
          </Button>
        )}
        {list.data && (
          <>
            <div className="nb-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Amount</th>
                    <th>Note</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.rows.map((row) => (
                    <tr key={row.id}>
                      <td>{row.expense_date}</td>
                      <td>{money(row.amount)}</td>
                      <td className="nb-expense-note">{row.note || '—'}</td>
                      <td>
                        <Button
                          variant="secondary"
                          disabled={busy || editBusy || deleteBusy || !!deleting}
                          onClick={() => {
                            setDeleted(false);
                            setEditing(row);
                            setEditAmount((row.amount / 100).toFixed(2));
                            setEditError('');
                            setUpdated(false);
                          }}
                        >
                          Edit amount
                        </Button>
                        <Button
                          variant="secondary"
                          disabled={busy || editBusy || deleteBusy || !!editing || !!deleting}
                          onClick={() => {
                            setDeleting(row);
                            setDeleteError('');
                            setDeleted(false);
                            setUpdated(false);
                          }}
                        >
                          Delete
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!list.data.count && <p>No expenses yet.</p>}
            {list.data.count > 25 && (
              <div className="nb-actions">
                <Button
                  variant="secondary"
                  disabled={!page || deleteBusy}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous expenses
                </Button>
                <span>
                  {page + 1} / {Math.ceil(list.data.count / 25)}
                </span>
                <Button
                  variant="secondary"
                  disabled={deleteBusy || (page + 1) * 25 >= list.data.count}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next expenses
                </Button>
              </div>
            )}
          </>
        )}
      </section>
      {deleting && active && (
        <Modal
          title="Delete expense?"
          onClose={() => {
            if (!deleteBusy) setDeleting(undefined);
          }}
        >
          <p>
            {deleting.expense_date} · {money(deleting.amount)} · {deleting.note || 'No note'}
          </p>
          <p>This expense will be removed permanently. Monthly totals will be updated.</p>
          <ErrorBox error={deleteError} />
          <div className="nb-actions">
            <Button
              loading={deleteBusy}
              onClick={async () => {
                if (deleteBusy) return;
                setDeleteBusy(true);
                setDeleteError('');
                try {
                  await api.deleteExpense(deleting);
                  setDeleting(undefined);
                  setDeleted(true);
                  setSaved(false);
                  setPage(0);
                } catch (e) {
                  setDeleteError((e as Error).message);
                } finally {
                  setDeleteBusy(false);
                }
              }}
            >
              Delete expense
            </Button>
            <Button
              variant="secondary"
              disabled={deleteBusy}
              onClick={() => setDeleting(undefined)}
            >
              Cancel
            </Button>
          </div>
        </Modal>
      )}
      {editing && active && (
        <Modal title="Edit expense amount" onClose={closeEdit}>
          <p>
            {editing.expense_date} · {editing.note || 'No note'}
          </p>
          <form
            className="nb-form"
            onSubmit={async (event) => {
              event.preventDefault();
              if (editBusy) return;
              setEditBusy(true);
              setEditError('');
              try {
                await api.updateExpenseAmount(editing, editAmount);
                setEditing(undefined);
                setSaved(false);
                setUpdated(true);
              } catch (e) {
                setEditError((e as Error).message);
              } finally {
                setEditBusy(false);
              }
            }}
          >
            <Field label="New expense amount (₹)">
              <input
                autoFocus
                required
                inputMode="decimal"
                disabled={editBusy}
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
              />
            </Field>
            <ErrorBox error={editError} />
            <div className="nb-actions">
              <Button type="submit" loading={editBusy} disabled={!editDirty}>
                Save changes
              </Button>
              <Button type="button" variant="secondary" disabled={editBusy} onClick={closeEdit}>
                Cancel
              </Button>
            </div>
          </form>
        </Modal>
      )}
      <section className="nb-panel">
        <h2>Month-wise expenses</h2>
        <ErrorBox error={finance.error?.message || ''} />
        {finance.isPending && <p>Loading monthly totals…</p>}
        {finance.isError && (
          <Button variant="secondary" onClick={() => void finance.refetch()}>
            Retry monthly totals
          </Button>
        )}
        {finance.data && (
          <>
            {!finance.data.months.length ? (
              <p>No expenses yet.</p>
            ) : (
              <div className="nb-table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th>Total expenses</th>
                    </tr>
                  </thead>
                  <tbody>
                    {finance.data.months.map((month) => (
                      <tr key={month.month}>
                        <td>
                          {new Date(month.month + '-01T12:00:00').toLocaleDateString('en-IN', {
                            month: 'long',
                            year: 'numeric',
                          })}
                        </td>
                        <td>{money(month.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
