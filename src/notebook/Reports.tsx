import { useQuery } from '@tanstack/react-query';
import { useState, useEffect } from 'react';
import { Download } from 'lucide-react';
import { Button, Field, ErrorBox } from '../components/ui';
import { dateToday, safeCSV, money, reportTotal, type ReportRow } from './model';
import * as api from './repository';
import { reportPDF, reportTableRows } from './reportPDF';
import { saveFile } from './media';
export default function Reports() {
  const [start, setStart] = useState(dateToday().slice(0, 8) + '01'),
    [end, setEnd] = useState(dateToday()),
    [rows, setRows] = useState<ReportRow[]>([]),
    [loaded, setLoaded] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [page, setPage] = useState(0);
  const reportQuery = useQuery({ ...api.reportOptions(start, end), enabled: loaded });
  useEffect(() => {
    if (reportQuery.data) setRows(reportQuery.data);
  }, [reportQuery.data]);
  const pdfRows = reportTableRows(rows);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="nb-page-intro nb-heading">
        <div>
          <span className="nb-eyebrow">YOUR SHOP RECORDS</span>
          <h1>Reports</h1>
          <p>Choose dates to view orders, bills and payments.</p>
        </div>
        <span className="nb-page-icon">
          <Download size={27} />
        </span>
      </div>
      <section className="nb-panel nb-form">
        <div className="nb-two">
          <Field label="Start date">
            <input
              type="date"
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                setLoaded(false);
              }}
            />
          </Field>
          <Field label="End date">
            <input
              type="date"
              value={end}
              onChange={(e) => {
                setEnd(e.target.value);
                setLoaded(false);
              }}
            />
          </Field>
        </div>
        <Button
          loading={busy}
          onClick={() =>
            void run(async () => {
              const result = await api.report(start, end);
              setRows(result);
              setLoaded(true);
              setPage(0);
            })
          }
        >
          Show records
        </Button>
        <p>
          Bills appear by bill date. Orders without a bill appear by order date. New customers with
          no orders or bills in these dates also appear. Each order is counted only once.
        </p>
        <ErrorBox error={error || reportQuery.error?.message || ''} />
        {loaded && (
          <>
            <div className="nb-heading">
              <h2>
                {rows.length} records · {start} to {end}
              </h2>
              <div className="nb-actions">
                <Button
                  variant="secondary"
                  disabled={busy || !pdfRows.length}
                  onClick={() =>
                    void run(async () => {
                      if (pdfRows.length > 2000)
                        throw new Error(
                          'For a readable PDF, choose a shorter date range (up to 2,000 records). CSV supports larger reports.',
                        );
                      await saveFile(
                        await reportPDF(rows, start, end),
                        `Vastra-report-${start}-${end}.pdf`,
                      );
                    })
                  }
                >
                  <Download size={20} />
                  PDF report
                </Button>
                <Button
                  variant="secondary"
                  disabled={!rows.length || busy}
                  onClick={() =>
                    saveFile(
                      new Blob(
                        [
                          safeCSV([
                            ...rows.map((r) => ({
                              'Record type': r.kind,
                              'Customer name': r.customer,
                              'Mobile number': r.mobile,
                              'Customer ID': r.customer_code,
                              'Activity date': r.activity_date,
                              'Order date': r.order_date,
                              'Bill number': r.bill_number,
                              'Work descriptions': r.description,
                              'Total INR': (r.total / 100).toFixed(2),
                              'Advance INR': (r.advance / 100).toFixed(2),
                              'Balance INR': (r.balance / 100).toFixed(2),
                            })),
                            {
                              'Record type': 'Total',
                              'Customer name': '',
                              'Mobile number': '',
                              'Customer ID': '',
                              'Activity date': '',
                              'Order date': '',
                              'Bill number': '',
                              'Work descriptions': '',
                              'Total INR': (reportTotal(rows) / 100).toFixed(2),
                              'Advance INR': '',
                              'Balance INR': '',
                            },
                          ]),
                        ],
                        { type: 'text/csv;charset=utf-8' },
                      ),
                      `Vastra-report-${start}-${end}.csv`,
                    )
                  }
                >
                  <Download size={20} />
                  CSV report
                </Button>
              </div>
            </div>
            <p>
              PDF includes only Order ID, customer name, price and date. Customers without orders or
              bills are not included in the PDF.
            </p>
            <div className="nb-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Customer / mobile</th>
                    <th>Order / bill date</th>
                    <th>Bill / work</th>
                    <th>Total</th>
                    <th>Advance</th>
                    <th>Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(page * 25, page * 25 + 25).map((r, i) => (
                    <tr key={i}>
                      <td>
                        {r.customer}
                        <small>{r.mobile}</small>
                      </td>
                      <td>{r.order_date || r.activity_date}</td>
                      <td>
                        {r.bill_number || r.kind}
                        <small>{r.description}</small>
                      </td>
                      <td>{money(r.total)}</td>
                      <td>{money(r.advance)}</td>
                      <td>{money(r.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > 25 && (
              <div className="nb-actions">
                <Button variant="secondary" disabled={!page} onClick={() => setPage((p) => p - 1)}>
                  Previous records
                </Button>
                <span>
                  {page + 1} / {Math.ceil(rows.length / 25)}
                </span>
                <Button
                  variant="secondary"
                  disabled={(page + 1) * 25 >= rows.length}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next records
                </Button>
              </div>
            )}
            {!rows.length && <p>No records for these dates.</p>}
          </>
        )}
      </section>
    </>
  );
}
