import { useRef, useState } from 'react';
import {
  Download,
  Upload,
  Database,
  ShieldCheck,
  Plus,
  Trash2,
  Save,
  RefreshCcw,
  HardDrive,
  Image,
  Check,
  ExternalLink,
  LogOut,
  Wifi,
  LockKeyhole,
  FileArchive,
  FileSpreadsheet,
} from 'lucide-react';
import JSZip from 'jszip';
import { useStore } from '../store';
import { collections, getBills, importBills, logout, resetDemo } from '../db';
import { parseBackup, verifyReferences, csv } from '../backup';
import {
  base,
  today,
  defaultTemplates,
  type Template,
  type Collection,
  type Entity,
  type Settings as SettingsType,
} from '../types';
import { Button, Field, ErrorBox, Modal, useSubmit } from '../components/ui';
import { downloadBlob } from '../components/forms';
import BillViewer from '../components/BillViewer';
import { packShopFile, readShopFile } from '../files';
export default function Settings() {
  const {
    data,
    demo,
    localOnly,
    user,
    save,
    batch,
    refresh,
    sync,
    syncState,
    pending,
    error: syncError,
    toast,
  } = useStore();
  const [business, setBusiness] = useState(data.settings[0]?.businessName || 'KotaLabs'),
    [templates, setTemplates] = useState<Template[]>(
      structuredClone(data.settings[0]?.templates || defaultTemplates),
    ),
    [garment, setGarment] = useState(0),
    [backupBusy, setBackupBusy] = useState(false),
    [error, setError] = useState(''),
    [restore, setRestore] = useState<ReturnType<typeof parseBackup>>(),
    [billInfo, setBillInfo] = useState<{ id: string; createdAt: string }[]>([]),
    [billModal, setBillModal] = useState(false),
    [viewBill, setViewBill] = useState<string>(),
    [billParts, setBillParts] = useState<{ count: number; size: number }[]>([]),
    [exportPicker, setExportPicker] = useState(false);
  const file = useRef<HTMLInputElement>(null),
    billFile = useRef<HTMLInputElement>(null);
  const { saving, error: formError, run } = useSubmit();
  const existing = Object.fromEntries(
    collections.map((c) => [c, new Set(data[c].map((e) => e.id))]),
  ) as Record<Collection, Set<string>>;
  const updateTemplate = (fields: Template['fields']) =>
    setTemplates(templates.map((t, i) => (i === garment ? { ...t, fields } : t)));
  async function saveBackup() {
    setBackupBusy(true);
    setError('');
    try {
      const payload = {
        app: 'kotalabs',
        version: 1,
        exportedAt: new Date().toISOString(),
        demo,
        data,
      };
      downloadBlob(
        await packShopFile(payload, 'records.data'),
        `KotaLabs-${demo ? 'DEMO-' : ''}backup-${today()}.zip`,
      );
      toast('Backup file prepared. Keep a copy somewhere safe.');
    } catch {
      setError('The backup could not be saved. Please try again.');
    } finally {
      setBackupBusy(false);
    }
  }
  async function exportBills(part = 0) {
    setBackupBusy(true);
    setError('');
    try {
      const all = await getBills();
      if (!all.length) throw new Error('There are no scanned bill images on this device yet.');
      const groups: (typeof all)[] = [];
      let current: typeof all = [],
        bytes = 0;
      for (const b of all) {
        if (current.length && (current.length >= 25 || bytes + b.blob.size > 50 * 1024 * 1024)) {
          groups.push(current);
          current = [];
          bytes = 0;
        }
        current.push(b);
        bytes += b.blob.size;
      }
      if (current.length) groups.push(current);
      if (!part && groups.length > 1) {
        setBillParts(
          groups.map((g) => ({ count: g.length, size: g.reduce((s, b) => s + b.blob.size, 0) })),
        );
        setExportPicker(true);
        return;
      }
      const bills = groups[Math.max(0, part - 1)];
      if (!bills) throw new Error('This backup batch is no longer available. Reopen image backup.');
      const zip = new JSZip();
      zip.file(
        'manifest.json',
        JSON.stringify({
          app: 'kotalabs-bills',
          version: 1,
          bills: bills.map((b) => ({ id: b.id, createdAt: b.createdAt, type: b.blob.type })),
        }),
      );
      for (const b of bills) zip.file(`bills/${b.id}`, b.blob);
      downloadBlob(
        await zip.generateAsync({ type: 'blob' }),
        `KotaLabs-bills-${today()}-part${part || 1}of${groups.length}.zip`,
      );
      toast(`${bills.length} original bill images backed up`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBackupBusy(false);
    }
  }
  async function readBackup(f: File) {
    setError('');
    try {
      if (f.size > 100 * 1024 * 1024) throw new Error('The backup must be smaller than 100 MB.');
      const parsed = parseBackup(await readShopFile(f, 'records.data', 100 * 1024 * 1024));
      if (!demo && parsed.demo)
        throw new Error('Demo backups cannot be restored into a live workspace.');
      verifyReferences(parsed.data, data);
      setRestore(parsed);
    } catch (e) {
      setError('This backup could not be restored. ' + (e as Error).message);
    }
  }
  async function restoreBills(f: File) {
    setBackupBusy(true);
    setError('');
    try {
      if (f.size > 250 * 1024 * 1024)
        throw new Error('Restore bill backups in batches smaller than 250 MB.');
      const zip = await JSZip.loadAsync(f);
      const manifest = JSON.parse(await zip.file('manifest.json')!.async('text'));
      if (
        manifest.app !== 'kotalabs-bills' ||
        manifest.version !== 1 ||
        !Array.isArray(manifest.bills) ||
        manifest.bills.length > 10000
      )
        throw new Error('Not a valid KotaLabs bill archive.');
      if (
        !confirm(
          `Restore ${manifest.bills.length} local bill images? Existing images with the same ID are replaced.`,
        )
      )
        return;
      const bills = [];
      let total = 0;
      for (const b of manifest.bills) {
        if (
          !/^[a-zA-Z0-9-]{1,100}$/.test(b.id) ||
          !/^image\/(jpeg|png|webp)$/.test(b.type) ||
          Number.isNaN(Date.parse(b.createdAt))
        )
          throw new Error('Invalid bill metadata.');
        const entry = zip.file(`bills/${b.id}`);
        if (!entry) throw new Error(`Missing image ${b.id}`);
        const raw = await entry.async('uint8array');
        total += raw.byteLength;
        if (raw.byteLength > 25 * 1024 * 1024 || total > 250 * 1024 * 1024)
          throw new Error('Archive exceeds the restore size limit.');
        bills.push({
          id: b.id,
          blob: new Blob([new Uint8Array(raw)], { type: b.type }),
          createdAt: b.createdAt,
        });
      }
      await importBills(bills);
      toast(`${bills.length} bill images restored locally`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBackupBusy(false);
    }
  }
  return (
    <div className="page-enter">
      <div className="eyebrow">A WORKSPACE THAT FITS YOUR BUSINESS</div>
      <div className="page-heading">
        <div>
          <h1>
            Make it your own<span className="blue-dot">.</span>
          </h1>
          <p>Your preferences, your data, your peace of mind.</p>
        </div>
      </div>
      <ErrorBox error={error} />
      <div className="settings-layout">
        <div className="settings-main">
          <form
            className="panel settings-panel"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                if (!business.trim()) throw new Error('Enter a business name.');
                if (templates.length > 30) throw new Error('Use at most 30 garment templates.');
                for (const t of templates) {
                  if (
                    !t.fields.length ||
                    t.fields.length > 50 ||
                    t.fields.some((f) => !f.label.trim()) ||
                    new Set(t.fields.map((f) => f.label.trim().toLowerCase())).size !==
                      t.fields.length
                  )
                    throw new Error(`Use unique, non-empty fields for ${t.garment}.`);
                }
                const settings: SettingsType = {
                  ...(data.settings[0] || { ...base('SET'), id: 'business' }),
                  businessName: business.trim(),
                  templates,
                };
                await save('settings', settings);
                toast('Workspace preferences saved');
              });
            }}
          >
            <div className="panel-head">
              <div>
                <h2>The details that make it yours</h2>
                <p>Business identity & measurement templates</p>
              </div>
              <ShieldCheck size={21} />
            </div>
            <div className="form-body">
              <ErrorBox error={formError} />
              <Field label="Business name">
                <input
                  required
                  maxLength={120}
                  value={business}
                  onChange={(e) => setBusiness(e.target.value)}
                />
              </Field>
              <div className="form-divider" />
              <div className="section-head">
                <div>
                  <h3>Measurement templates</h3>
                  <p>Choose what matters for each garment. Existing records won’t change.</p>
                </div>
              </div>
              <Field label="Garment">
                <select value={garment} onChange={(e) => setGarment(+e.target.value)}>
                  {templates.map((t, i) => (
                    <option key={i} value={i}>
                      {t.garment}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="template-editor-head">
                <span>MEASUREMENT NAME</span>
                <span>REQUIRED</span>
              </div>
              <div className="template-editor">
                {templates[garment].fields.map((f, i) => (
                  <div key={i}>
                    <input
                      aria-label={`Template field ${i + 1}`}
                      maxLength={40}
                      value={f.label}
                      onChange={(e) =>
                        updateTemplate(
                          templates[garment].fields.map((x, j) =>
                            j === i ? { ...x, label: e.target.value } : x,
                          ),
                        )
                      }
                    />
                    <input
                      aria-label={`${f.label} required`}
                      type="checkbox"
                      checked={f.required}
                      onChange={(e) =>
                        updateTemplate(
                          templates[garment].fields.map((x, j) =>
                            j === i ? { ...x, required: e.target.checked } : x,
                          ),
                        )
                      }
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Remove ${f.label}`}
                      onClick={() =>
                        updateTemplate(templates[garment].fields.filter((_, j) => i !== j))
                      }
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>
              <Button
                type="button"
                variant="ghost"
                onClick={() =>
                  updateTemplate([
                    ...templates[garment].fields,
                    { label: `Custom ${templates[garment].fields.length + 1}`, required: false },
                  ])
                }
              >
                <Plus size={16} />
                Add field
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  const g = prompt('New garment name');
                  if (
                    g?.trim() &&
                    g.trim().length <= 120 &&
                    templates.length < 30 &&
                    !templates.some((t) => t.garment.toLowerCase() === g.trim().toLowerCase())
                  ) {
                    setTemplates([
                      ...templates,
                      { garment: g.trim(), fields: structuredClone(defaultTemplates[0].fields) },
                    ]);
                    setGarment(templates.length);
                  }
                }}
              >
                <Plus size={16} />
                Add garment type
              </Button>
              <Button className="full" loading={saving} type="submit">
                <Save size={16} />
                Save preferences
              </Button>
            </div>
          </form>
          <section className="panel settings-panel">
            <div className="panel-head">
              <div>
                <h2>Your data. Always yours.</h2>
                <p>Manual backup & safe restore</p>
              </div>
              <Database size={21} />
            </div>
            <div className="form-body">
              <div className="notice amber">
                <LockKeyhole size={20} />
                <span>
                  Backups contain personal information and are not encrypted. Store them on an
                  protected device or drive. Backups are manual; keep a separate safe copy.
                </span>
              </div>
              <div className="backup-row">
                <span className="quick-icon blue">
                  <FileArchive size={22} />
                </span>
                <div>
                  <h3>Shop records backup</h3>
                  <p>Customers, measurements, orders, tailors & settings.</p>
                </div>
                <Button variant="secondary" loading={backupBusy} onClick={() => void saveBackup()}>
                  <Download size={16} />
                  Save backup
                </Button>
              </div>
              <div className="backup-row">
                <span className="quick-icon green">
                  <FileSpreadsheet size={22} />
                </span>
                <div>
                  <h3>Spreadsheet exports</h3>
                  <p>
                    Open these reports in a spreadsheet app. Use a backup file to restore records.
                  </p>
                </div>
              </div>
              <div className="csv-actions">
                {(['customers', 'measurements', 'orders', 'tailors'] as const).map((c) => (
                  <Button
                    key={c}
                    variant="secondary"
                    onClick={() =>
                      downloadBlob(
                        new Blob(
                          ['\ufeff' + csv(data[c] as unknown as Record<string, unknown>[])],
                          { type: 'text/csv;charset=utf-8' },
                        ),
                        `KotaLabs-${c}-${today()}.csv`,
                      )
                    }
                  >
                    <Download size={14} />
                    {c}
                  </Button>
                ))}
              </div>
              <div className="form-divider" />
              <div className="backup-row">
                <span className="quick-icon violet">
                  <Image size={22} />
                </span>
                <div>
                  <h3>Local bill photographs</h3>
                  <p>
                    Original scans from this device. Large libraries export in safe 50 MB / 25-image
                    batches.
                  </p>
                </div>
              </div>
              <div className="backup-actions">
                <Button variant="secondary" loading={backupBusy} onClick={() => void exportBills()}>
                  <Download size={16} />
                  Save bill photos
                </Button>
                <Button
                  variant="secondary"
                  disabled={backupBusy}
                  onClick={() => billFile.current?.click()}
                >
                  <Upload size={16} />
                  Restore images
                </Button>
                <Button
                  variant="ghost"
                  onClick={async () => {
                    setBillInfo((await getBills()).map(({ id, createdAt }) => ({ id, createdAt })));
                    setBillModal(true);
                  }}
                >
                  View local files
                </Button>
              </div>
              <div className="form-divider" />
              <div className="backup-row">
                <span className="quick-icon orange">
                  <Upload size={21} />
                </span>
                <div>
                  <h3>Restore saved records</h3>
                  <p>Imports new records. Existing IDs are kept unchanged.</p>
                </div>
                <Button variant="secondary" onClick={() => file.current?.click()}>
                  Choose backup file
                </Button>
              </div>
              <details className="restore-instructions">
                <summary>How to restore on another device</summary>
                <ol>
                  <li>Install or open KotaLabs on the other device.</li>
                  <li>
                    Tap “Choose backup file” and select the shop backup you saved. Review the
                    records before restoring.
                  </li>
                  <li>
                    Choose “Restore images” and select each saved bill-photo backup to recover the
                    original photographs.
                  </li>
                  <li>
                    Check several customer histories and bill photos before removing anything from
                    your old device.
                  </li>
                </ol>
                <p>
                  Drawings are temporary and are not included. Export them before leaving the
                  studio.
                </p>
              </details>
            </div>
          </section>
        </div>
        <aside className="settings-aside">
          <section className="panel settings-panel">
            <div className="panel-head">
              <h2>Workspace connection</h2>
              <Wifi size={19} />
            </div>
            <div className="form-body">
              <span className={`connection-tag ${demo ? 'demo' : ''}`}>
                <span />
                {localOnly
                  ? 'Saved on this phone'
                  : demo
                    ? 'Local demo workspace'
                    : 'Cloud backup connected'}
              </span>
              <p className="help-text">
                {localOnly
                  ? 'Your shop records are stored only on this phone. No sign-in or internet is needed. Back up records and bill photos regularly; clearing app storage or uninstalling removes them.'
                  : demo
                    ? 'Sample records are stored in this browser only. No real customer data is sent to a cloud service.'
                    : 'Signed in as ' + user?.email}
              </p>
              {localOnly ? (
                <p className="help-text">
                  Online sync and staff accounts will be added later. This version starts empty,
                  with no sample customers. Use Save backup to protect your records.
                </p>
              ) : demo ? (
                <>
                  <h3>Ready for your real business?</h3>
                  <p className="help-text">
                    Ask your app administrator to connect your shop and set up staff sign-in when
                    you are ready for online sync.
                  </p>
                  <p className="help-text">
                    Your real shop will start with a separate, empty customer list. The sample
                    records will not be copied over.
                  </p>
                </>
              ) : (
                <>
                  <p className="help-text">
                    {syncState} · {pending} pending changes
                  </p>
                  <ErrorBox error={syncError} />
                  <Button variant="secondary" className="full" onClick={() => void sync()}>
                    <RefreshCcw size={16} />
                    Sync now
                  </Button>
                  <Button
                    variant="ghost"
                    className="full"
                    onClick={() => {
                      if (pending) {
                        toast('Sync or export pending changes before signing out.', 'error');
                        return;
                      }
                      if (confirm('Sign out? Local records remain on this trusted device.'))
                        void logout();
                    }}
                  >
                    <LogOut size={16} />
                    Sign out
                  </Button>
                </>
              )}
            </div>
          </section>
          <section className="panel settings-panel">
            <div className="form-body">
              <span className="quick-icon green">
                <ShieldCheck size={23} />
              </span>
              <h3>Keep your device trusted.</h3>
              <p className="help-text">
                Use an Android screen lock, device encryption, a dedicated staff profile, and
                restrict access to downloads. Local browser storage is not an encrypted vault.
              </p>
              <p className="help-text">
                Clearing browser data removes local bills and unsynced records. Back up regularly.
              </p>
              <Button
                variant="secondary"
                className="full"
                onClick={async () => {
                  const granted = await navigator.storage?.persist?.();
                  toast(
                    granted
                      ? 'Persistent storage granted. Keep making backups.'
                      : 'The browser manages persistence. Continue regular backups.',
                  );
                }}
              >
                <HardDrive size={16} />
                Request persistent storage
              </Button>
            </div>
          </section>
          {demo && (
            <section className="panel settings-panel">
              <div className="form-body">
                <h3>Start fresh in the demo</h3>
                <p className="help-text">Reset all sample records and local demo bill photos.</p>
                <Button
                  variant="danger"
                  className="full"
                  onClick={async () => {
                    if (
                      confirm(
                        'Delete all local demo records and bill photos, then reload the samples?',
                      )
                    ) {
                      await resetDemo();
                      await refresh();
                      location.reload();
                    }
                  }}
                >
                  <RefreshCcw size={16} />
                  Reset demo data
                </Button>
              </div>
            </section>
          )}
        </aside>
      </div>
      <input
        className="sr-only"
        ref={file}
        type="file"
        aria-label="Choose shop backup file"
        accept=".zip,.json,application/zip,application/json"
        onChange={(e) => {
          if (e.target.files?.[0]) void readBackup(e.target.files[0]);
          e.target.value = '';
        }}
      />
      <input
        className="sr-only"
        ref={billFile}
        type="file"
        accept=".zip,application/zip"
        onChange={(e) => {
          if (e.target.files?.[0]) void restoreBills(e.target.files[0]);
          e.target.value = '';
        }}
      />
      {restore && (
        <Modal
          title="Review your restore"
          subtitle="New records will be added. Existing IDs will not be overwritten."
          onClose={() => setRestore(undefined)}
        >
          <div className="form-body">
            <div className="notice">
              Backup from {new Date(restore.exportedAt).toLocaleString('en-IN')}{' '}
              {restore.demo ? '· Demo data' : ''}
            </div>
            {collections.map((c) => (
              <div className="restore-count" key={c}>
                <span>{c}</span>
                <b>
                  {restore.data[c].filter((e) => !existing[c].has(e.id)).length} new ·{' '}
                  {restore.data[c].filter((e) => existing[c].has(e.id)).length} existing
                </b>
              </div>
            ))}
            <Button
              className="full"
              loading={saving}
              onClick={() =>
                void run(async () => {
                  verifyReferences(restore.data, data);
                  await batch(
                    collections.flatMap((c) =>
                      restore.data[c]
                        .filter((e) => !existing[c].has(e.id))
                        .map((entity) => ({ c, entity: entity as Entity })),
                    ),
                  );
                  setRestore(undefined);
                  toast('New records restored successfully');
                })
              }
            >
              <Check size={17} />
              Restore new records
            </Button>
            <ErrorBox error={formError} />
          </div>
        </Modal>
      )}
      {billModal && (
        <Modal
          title="Local bill images"
          subtitle="Stored only in this browser on this device."
          onClose={() => setBillModal(false)}
        >
          <div className="form-body">
            {billInfo.length ? (
              billInfo.map((b) => (
                <div key={b.id} className="backup-row">
                  <Image size={20} />
                  <div>
                    <h3>{b.id.slice(0, 8)}</h3>
                    <p>{new Date(b.createdAt).toLocaleString('en-IN')}</p>
                  </div>
                  <Button variant="secondary" onClick={() => setViewBill(b.id)}>
                    View original
                  </Button>
                </div>
              ))
            ) : (
              <p>No scanned bill images yet.</p>
            )}
            <Button
              variant="secondary"
              disabled={!billInfo.length}
              onClick={() => void exportBills()}
            >
              <Download size={16} />
              Download all originals
            </Button>
          </div>
        </Modal>
      )}
      {exportPicker && (
        <Modal
          title="Back up your bill library"
          subtitle="Download every batch. Each ZIP can be restored separately on a new device."
          onClose={() => setExportPicker(false)}
        >
          <div className="form-body">
            {billParts.map((part, i) => (
              <div className="backup-row" key={i}>
                <span className="quick-icon violet">
                  <Image size={19} />
                </span>
                <div>
                  <h3>
                    Batch {i + 1} of {billParts.length}
                  </h3>
                  <p>
                    {part.count} original images · {(part.size / 1024 / 1024).toFixed(1)} MB
                  </p>
                </div>
                <Button
                  variant="secondary"
                  loading={backupBusy}
                  onClick={() => void exportBills(i + 1)}
                >
                  <Download size={16} />
                  Download ZIP
                </Button>
              </div>
            ))}
          </div>
        </Modal>
      )}
      {viewBill && <BillViewer id={viewBill} onClose={() => setViewBill(undefined)} />}
    </div>
  );
}
