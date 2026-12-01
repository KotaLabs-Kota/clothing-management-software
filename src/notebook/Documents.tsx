import { useEffect, useState } from 'react';
import { Share2, Download, MessageCircle } from 'lucide-react';
import { Button, ErrorBox } from '../components/ui';
import { saveFile, shareFiles, shareText } from './media';
import SavedDesigns from './SavedDesigns';
import { money, type Bill, type Person, type ReportRow } from './model';
export type DocumentLine = { text: string; bold?: boolean; space?: number };
export async function documentPDF(title: string, lines: DocumentLine[]) {
  await Promise.all([
    document.fonts.load('24px Manrope'),
    document.fonts.load('24px "Noto Sans Devanagari"', 'नमस्ते'),
  ]);
  await document.fonts.ready;
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  let canvas!: HTMLCanvasElement,
    ctx!: CanvasRenderingContext2D,
    y = 0,
    page = 0;
  function newPage() {
    canvas = document.createElement('canvas');
    canvas.width = 1240;
    canvas.height = 1754;
    ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 1240, 1754);
    ctx.fillStyle = '#17324d';
    ctx.font = 'bold 34px Manrope, "Noto Sans Devanagari", sans-serif';
    ctx.fillText('Vastra', 70, 80);
    ctx.font = '24px Manrope, "Noto Sans Devanagari", sans-serif';
    ctx.fillText(title, 70, 125);
    ctx.strokeStyle = '#d8dee6';
    ctx.beginPath();
    ctx.moveTo(70, 150);
    ctx.lineTo(1170, 150);
    ctx.stroke();
    y = 195;
  }
  function flush() {
    ctx.fillStyle = '#6a7888';
    ctx.font = '18px Manrope, "Noto Sans Devanagari", sans-serif';
    ctx.fillText(`Vastra · Designed by KotaLabs · ${page + 1}`, 70, 1705);
    if (page++) pdf.addPage();
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, 595.28, 841.89);
  }
  newPage();
  for (const line of lines) {
    ctx.font = `${line.bold ? 'bold ' : ''}24px Manrope, "Noto Sans Devanagari", sans-serif`;
    ctx.fillStyle = '#243449';
    const wrap = (text: string) => {
      const rows: string[] = [];
      let row = '';
      for (const char of text) {
        if (char === '\n' || ctx.measureText(row + char).width > 1090) {
          rows.push(row);
          row = char === '\n' ? '' : char;
        } else row += char;
      }
      rows.push(row);
      return rows;
    };
    for (const row of wrap(line.text)) {
      if (y > 1620) {
        flush();
        newPage();
        ctx.font = `${line.bold ? 'bold ' : ''}24px Manrope, "Noto Sans Devanagari", sans-serif`;
        ctx.fillStyle = '#243449';
      }
      ctx.fillText(row, 70, y);
      y += 38;
    }
    y += line.space ?? 8;
  }
  flush();
  return pdf.output('blob');
}
export function billLines(bill: Bill, person: Person): DocumentLine[] {
  return [
    { text: `Bill ${bill.bill_number}`, bold: true },
    { text: `Date: ${bill.bill_date}` },
    { text: `Customer: ${person.name} · ${person.customer_code}` },
    { text: `Mobile: ${person.phone}`, space: 30 },
    ...bill.bill_items.map((i) => ({ text: `${i.description} — ${money(i.amount)}` })),
    { text: `Subtotal: ${money(bill.subtotal)}`, space: 4 },
    { text: `Discount: ${money(bill.discount)}` },
    { text: `Total: ${money(bill.total_amount)}`, bold: true },
    { text: `Advance paid: ${money(bill.advance_amount)}` },
    { text: `Remaining balance: ${money(bill.balance_amount)}`, bold: true, space: 30 },
    { text: 'Thank you for your business.' },
  ];
}
export function reportLines(rows: ReportRow[]): DocumentLine[] {
  return rows.flatMap((r) => [
    { text: `${r.kind} · ${r.activity_date} · ${r.bill_number || r.customer_code}`, bold: true },
    { text: `${r.customer} · ${r.mobile}` },
    { text: `Order date: ${r.order_date || '—'} · ${r.description}` },
    {
      text: `Value ${money(r.total)} | Advance ${money(r.advance)} | Balance ${money(r.balance)}`,
      space: 24,
    },
  ]);
}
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
export function BillDocument({ bill, person }: { bill: Bill; person: Person }) {
  const [pdf, setPDF] = useState<Blob>(),
    [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    documentPDF('Customer bill', billLines(bill, person))
      .then((b) => {
        if (live) setPDF(b);
      })
      .catch(() => {
        if (live) setError('The PDF could not be prepared. Reopen this bill to retry.');
      });
    return () => {
      live = false;
    };
  }, [bill.id]);
  return (
    <div className="nb-form nb-bill-document">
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
        disabled={!pdf}
        onClick={() => pdf && saveFile(pdf, `${bill.bill_number}.pdf`)}
      >
        <Download size={20} />
        Download PDF bill
      </Button>
      <SharePanel
        text={`Vastra bill ${bill.bill_number}\nCustomer: ${person.name}\nDate: ${bill.bill_date}\nTotal: ${money(bill.total_amount)}\nAdvance: ${money(bill.advance_amount)}\nBalance: ${money(bill.balance_amount)}`}
        files={pdf ? [new File([pdf], `${bill.bill_number}.pdf`, { type: 'application/pdf' })] : []}
        busy={!pdf && !error}
      />
    </div>
  );
}
