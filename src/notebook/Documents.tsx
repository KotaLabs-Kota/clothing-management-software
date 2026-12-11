import { useEffect, useState } from 'react';
import { Share2, Download, MessageCircle } from 'lucide-react';
import { Button, ErrorBox } from '../components/ui';
import { saveFile, shareFiles, shareText } from './media';
import EditBill from './EditBill';
import * as api from './repository';
import SavedDesigns from './SavedDesigns';
import { billPDF } from './billPDF';
import { money, type Bill, type Person } from './model';
export function SharePanel({
  text,
  files,
  busy = false,
}: {
  text: string;
  files: File[];
  busy?: boolean;
}) {
  const [error, setError] = useState(''),
    [status, setStatus] = useState(''),
    [sharing, setSharing] = useState(false);
  async function run(fn: () => Promise<void>) {
    setSharing(true);
    setError('');
    setStatus('');
    try {
      await fn();
      setStatus(
        'Share menu opened. Choose WhatsApp and a contact, then send it there. This app cannot check if it was delivered.',
      );
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message);
    } finally {
      setSharing(false);
    }
  }
  return (
    <section className="nb-share">
      <h3>Share with any WhatsApp contact</h3>
      <p>Choose any contact in WhatsApp. This app cannot check if the message was sent.</p>
      <ErrorBox error={error} />
      {status && <p role="status">{status}</p>}
      <Button
        loading={sharing || busy}
        disabled={!files.length}
        onClick={() => void run(() => shareFiles(files, text))}
      >
        <MessageCircle size={21} />
        Share on WhatsApp
      </Button>
      <details>
        <summary>If combined sharing is not supported</summary>
        <p>
          Share the text first. Then share each attachment, or download and attach it in WhatsApp.
        </p>
        <textarea aria-label="Message to share" readOnly rows={6} value={text} />
        <div className="nb-actions">
          <Button variant="secondary" onClick={() => void run(() => shareText(text))}>
            Share text first
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              void navigator.clipboard
                .writeText(text)
                .then(() => setStatus('Text copied. Paste it into WhatsApp.'))
                .catch(() => setError('Copy is unavailable. Select and copy the text above.'))
            }
          >
            Copy text
          </Button>
        </div>
        {files.map((f) => (
          <div className="nb-actions" key={f.name}>
            <Button variant="secondary" onClick={() => void run(() => shareFiles([f], ''))}>
              <Share2 size={18} />
              Share{' '}
              {f.name.endsWith('.pdf')
                ? 'PDF'
                : f.name.includes('collage')
                  ? 'design collage'
                  : f.name.startsWith('measurement')
                    ? 'measurement photo'
                    : 'design image'}
            </Button>
            <Button variant="secondary" onClick={() => saveFile(f, f.name)}>
              <Download size={18} />
              Download attachment
            </Button>
          </div>
        ))}
      </details>
    </section>
  );
}
export function BillDocument({
  bill,
  person,
  onChanged,
  onDeleted,
  onBusy = () => {},
}: {
  bill: Bill;
  person: Person;
  onChanged?: (b: Bill) => void;
  onDeleted?: () => void;
  onBusy?: (busy: boolean) => void;
}) {
  const [prepared, setPDF] = useState<{ key: string; blob: Blob }>(),
    [editing, setEditing] = useState(false),
    [deleting, setDeleting] = useState(false),
    [deleteLocked, setDeleteLocked] = useState(false),
    [error, setError] = useState('');
  const key = JSON.stringify([bill, person]);
  const pdf = prepared?.key === key ? prepared.blob : undefined;
  useEffect(() => {
    let live = true;
    setError('');
    billPDF(bill, person)
      .then((b) => {
        if (live) setPDF({ key, blob: b });
      })
      .catch(() => {
        if (live) setError('The PDF could not be prepared. Reopen this bill to retry.');
      });
    return () => {
      live = false;
    };
  }, [key]);
  useEffect(() => {
    onBusy(editing || deleting);
    return () => onBusy(false);
  }, [editing, deleting, onBusy]);
  if (editing && onChanged)
    return (
      <EditBill
        bill={bill}
        onBusy={(busy) => onBusy(busy || editing)}
        onCancel={() => setEditing(false)}
        onSaved={(b) => {
          onChanged(b);
          setEditing(false);
        }}
      />
    );
  return (
    <div className="nb-form nb-bill-document">
      {(onChanged || onDeleted) && (
        <div className="nb-actions">
          {onChanged && (
            <Button
              variant="secondary"
              disabled={deleting || deleteLocked}
              onClick={() => setEditing(true)}
            >
              Edit bill
            </Button>
          )}
          {onDeleted && (
            <Button
              variant="secondary"
              loading={deleting}
              onClick={async () => {
                if (
                  deleting ||
                  (!deleteLocked &&
                    !confirm(
                      `Delete ${bill.bill_number}? This cannot be undone. Its items will be removed and any linked order can be billed again. Photos and the order stay unchanged.`,
                    ))
                )
                  return;
                setDeleting(true);
                setDeleteLocked(true);
                onBusy(true);
                setError('');
                try {
                  await api.deleteBill(bill);
                  onDeleted();
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setDeleting(false);
                  onBusy(false);
                }
              }}
            >
              {deleteLocked ? 'Retry delete bill' : 'Delete bill'}
            </Button>
          )}
        </div>
      )}
      {deleteLocked && !deleting && (
        <p>
          The delete may have reached the server. Retry, or close and reopen the bill list to check.
        </p>
      )}
      <h3>
        {bill.bill_number} · {bill.bill_date}
      </h3>
      <p>
        {person.name} · {person.phone}
      </p>
      <table>
        <thead>
          <tr>
            <th>Work description</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {bill.bill_items.map((i, n) => (
            <tr key={i.id || n}>
              <td>{i.description}</td>
              <td>{money(i.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="nb-totals">
        <span>
          Subtotal <b>{money(bill.subtotal)}</b>
        </span>
        <span>
          Discount <b>{money(bill.discount)}</b>
        </span>
        <span>
          Total <b>{money(bill.total_amount)}</b>
        </span>
        <span>
          Advance <b>{money(bill.advance_amount)}</b>
        </span>
        <span>
          Balance <b>{money(bill.balance_amount)}</b>
        </span>
      </div>
      <SavedDesigns key={bill.order_id || bill.id} orderId={bill.order_id} />
      <p>
        Saved designs are shown here in the app; the PDF bill contains the billing details only.
      </p>
      <ErrorBox error={error} />
      <Button
        variant="secondary"
        disabled={!pdf || deleteLocked}
        onClick={() => pdf && saveFile(pdf, `${bill.bill_number}.pdf`)}
      >
        <Download size={20} />
        Download PDF bill
      </Button>
      <SharePanel
        text={`Vastra bill ${bill.bill_number}\nCustomer: ${person.name}\nDate: ${bill.bill_date}\nTotal: ${money(bill.total_amount)}\nAdvance: ${money(bill.advance_amount)}\nBalance: ${money(bill.balance_amount)}`}
        files={
          pdf && !deleteLocked
            ? [new File([pdf], `${bill.bill_number}.pdf`, { type: 'application/pdf' })]
            : []
        }
        busy={!pdf && !error}
      />
    </div>
  );
}
