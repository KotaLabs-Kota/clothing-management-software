import { useQuery } from '@tanstack/react-query';
import { useState, useEffect } from 'react';
import { Download } from 'lucide-react';
import JSZip from 'jszip';
import { Button, Field, ErrorBox } from '../components/ui';
import { dateToday, safeCSV, money, type ReportRow } from './model';
import * as api from './repository';
import { documentPDF, reportLines } from './Documents';
import { saveFile } from './media';
import { legacyDatabases, legacyBackup } from './legacy';
export default function Reports() {
  const [start, setStart] = useState(dateToday().slice(0, 8) + '01'),
    [end, setEnd] = useState(dateToday()),
    [rows, setRows] = useState<ReportRow[]>([]),
    [loaded, setLoaded] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [status, setStatus] = useState(''),
    [batch, setBatch] = useState(0),
    [designBatch, setDesignBatch] = useState(0),
    [page, setPage] = useState(0);
  const [legacy, setLegacy] = useState<string[]>([]);
  const reportQuery = useQuery({ ...api.reportOptions(start, end), enabled: loaded });
  useEffect(() => {
    if (reportQuery.data) setRows(reportQuery.data);
  }, [reportQuery.data]);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setStatus('');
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
          <span className="nb-eyebrow">THE BIG PICTURE, WITHOUT THE FUSS</span>
          <h1>Reports</h1>
          <p>Pick your dates. See the details. Keep a copy.</p>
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
          Bill dates select bills; order dates select unbilled orders. Customers added during this
          range are included when they have no activity in the range. Linked orders are not
          double-counted.
        </p>
        <ErrorBox error={error || reportQuery.error?.message || ''} />
        {status && <p role="status">{status}</p>}
        {loaded && (
          <>
            <div className="nb-heading">
              <h2>
                {rows.length} records · {start} to {end}
              </h2>
              <div className="nb-actions">
                <Button
                  variant="secondary"
                  disabled={busy || !rows.length}
                  onClick={() =>
                    void run(async () => {
                      if (rows.length > 2000)
                        throw new Error(
                          'For a readable PDF, choose a shorter date range (up to 2,000 records). CSV supports larger reports.',
                        );
                      saveFile(
                        await documentPDF(`Report · ${start} to ${end}`, reportLines(rows)),
                        `KotaLabs-report-${start}-${end}.pdf`,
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
                          safeCSV(
                            rows.map((r) => ({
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
                          ),
                        ],
                        { type: 'text/csv;charset=utf-8' },
                      ),
                      `KotaLabs-report-${start}-${end}.csv`,
                    )
                  }
                >
                  <Download size={20} />
                  CSV report
                </Button>
              </div>
            </div>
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
      <details className="nb-panel">
        <summary>Keep a safe backup of shop records and photographs</summary>
        <p>
          These backups include all dates, independent of the report filters. Keep them on a
          protected drive. Backups contain personal information and are not encrypted by KotaLabs.
          Unsaved drawings are not included. Download measurement and saved-design batches
          separately. Downloaded files are not automatic backups.
        </p>
        <div className="nb-actions">
          <Button
            variant="secondary"
            loading={busy}
            onClick={() =>
              void run(async () => {
                const records = await api.backupRecords();
                const zip = new JSZip();
                zip.file('shop-records.data', JSON.stringify(records));
                saveFile(
                  await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }),
                  `KotaLabs-records-${dateToday()}.zip`,
                );
                setStatus(
                  'Record backup prepared. Complete the save on your device. Photographs are backed up separately.',
                );
              })
            }
          >
            Save all shop records
          </Button>
          <Button
            variant="secondary"
            loading={busy}
            onClick={() =>
              void run(async () => {
                const photos = await api.photoBatch(batch);
                if (!photos.length) {
                  setStatus('No more photograph batches. Keep every previously downloaded batch.');
                  return;
                }
                const zip = new JSZip();
                zip.file('photo-index.data', JSON.stringify(photos));
                for (let i = 0; i < photos.length; i++) {
                  setStatus(`Preparing photograph ${i + 1} of ${photos.length}…`);
                  const p = photos[i];
                  zip.file(
                    `${p.customer_id}/${p.measurement_date}-${p.id}.jpg`,
                    await api.photoBlob(p.id),
                  );
                }
                saveFile(
                  await zip.generateAsync({ type: 'blob' }),
                  `KotaLabs-measurements-${dateToday()}-batch-${batch + 1}.zip`,
                );
                setStatus(
                  `Photo batch ${batch + 1} prepared. Complete the save and keep all batches. If you cancelled the save, restart photo backup to repeat.`,
                );
                setBatch((b) => b + 1);
              })
            }
          >
            Save photo batch {batch + 1} (up to 25)
          </Button>
          <Button
            variant="secondary"
            loading={busy}
            onClick={() =>
              void run(async () => {
                const photos = await api.designBatch(designBatch);
                if (!photos.length) {
                  setStatus(
                    'No more saved-design batches. Keep all previously downloaded batches.',
                  );
                  return;
                }
                const zip = new JSZip();
                zip.file('design-index.data', JSON.stringify(photos));
                for (let i = 0; i < photos.length; i++) {
                  const p = photos[i];
                  setStatus(`Preparing saved design ${i + 1} of ${photos.length}…`);
                  zip.file(
                    `${p.customer_id}/${p.order_id}/${p.id}.${p.content_type === 'image/png' ? 'png' : 'jpg'}`,
                    await api.photoBlob(p.id, 'designs'),
                  );
                }
                saveFile(
                  await zip.generateAsync({ type: 'blob' }),
                  `KotaLabs-designs-${dateToday()}-batch-${designBatch + 1}.zip`,
                );
                setStatus(
                  `Design batch ${designBatch + 1} prepared. Complete the save and keep all batches. Restart photo backup if the save was cancelled.`,
                );
                setDesignBatch((n) => n + 1);
              })
            }
          >
            Save design batch {designBatch + 1} (up to 25)
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              setBatch(0);
              setDesignBatch(0);
              setStatus('Photo backup restarted at batch 1.');
            }}
          >
            Restart photo backup
          </Button>
        </div>
        <p>
          Do not delete the originals until another device has verified the backups. No records or
          history are automatically deleted. Restore/migration must be reviewed by the
          owner/administrator.
        </p>
      </details>
      <details className="nb-panel">
        <summary>Recover older on-device records</summary>
        <p>
          Use this on the original tablet and original app address. This read-only export keeps
          older records and original bill photographs; it does not import, change or delete them.
          Only export a database you are authorised to access. Older cloud records need a separate
          administrator export.
        </p>
        <Button
          variant="secondary"
          loading={busy}
          onClick={() =>
            void run(async () => {
              const names = await legacyDatabases();
              setLegacy(names);
              setStatus(
                names.length
                  ? 'Choose the older database to export.'
                  : 'No older databases found in this browser. Do not uninstall the original app or clear its storage.',
              );
            })
          }
        >
          Find older on-device records
        </Button>
        {legacy.map((name) => (
          <Button
            key={name}
            variant="secondary"
            loading={busy}
            onClick={() => {
              if (
                confirm(
                  `Export all older records and original photographs from ${name}? Keep this archive private.`,
                )
              )
                void run(async () => {
                  saveFile(await legacyBackup(name), `KotaLabs-older-records-${dateToday()}.zip`);
                  setStatus(
                    'Older-record archive prepared. Complete the device save, then have the administrator verify it before migration. Originals were not changed.',
                  );
                });
            }}
          >
            Export {name}
          </Button>
        ))}
      </details>
    </>
  );
}
