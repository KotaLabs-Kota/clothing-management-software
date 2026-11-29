import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  ScanLine,
  ShieldCheck,
  ArrowRight,
  Check,
  Plus,
  Trash2,
  FileText,
  RefreshCcw,
  AlertTriangle,
  Image,
  LoaderCircle,
} from 'lucide-react';
import { createWorker } from 'tesseract.js';
import { parseBill } from '../ocr';
import { nativeAndroid, recognizeNativeBill } from '../native';
import { useStore } from '../store';
import { saveBill } from '../db';
import {
  base,
  today,
  phoneDigits,
  validPhone,
  validateFields,
  garments,
  type Field as MField,
  type Customer,
  type Measurement,
} from '../types';
import { Button, Field, ErrorBox, useSubmit } from '../components/ui';
export default function Scanner() {
  const { data, batch, toast } = useStore();
  const [step, setStep] = useState<'capture' | 'review' | 'done'>('capture'),
    [file, setFile] = useState<File>(),
    [url, setUrl] = useState(''),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState(''),
    [ocrError, setOcrError] = useState(''),
    [raw, setRaw] = useState(''),
    [name, setName] = useState(''),
    [phone, setPhone] = useState(''),
    [garment, setGarment] = useState('Shirt'),
    [unit, setUnit] = useState<'in' | 'cm'>('in'),
    [date, setDate] = useState(today()),
    [notes, setNotes] = useState(''),
    [fields, setFields] = useState<MField[]>([]),
    [verified, setVerified] = useState(false),
    [savedName, setSavedName] = useState(''),
    [storedBillId, setStoredBillId] = useState('');
  const camera = useRef<HTMLInputElement>(null),
    upload = useRef<HTMLInputElement>(null),
    worker = useRef<Awaited<ReturnType<typeof createWorker>> | null>(null),
    mounted = useRef(true);
  const { saving, error, run } = useSubmit();
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      void worker.current?.terminate();
    };
  }, []);
  useEffect(() => {
    if (!file) {
      setUrl('');
      return;
    }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  function apply(text: string) {
    const parsed = parseBill(text);
    setName(parsed.name);
    setPhone(parsed.phone);
    setGarment(parsed.garment);
    setDate(parsed.date || today());
    setNotes(parsed.notes);
    setFields(
      parsed.fields.length
        ? parsed.fields
        : ['Length', 'Height', 'Chest', 'Waist', 'Shoulder', 'Sleeve', 'Neck'].map((label) => ({
            label,
            value: '',
            required: false,
          })),
    );
    setVerified(false);
  }
  async function recognize(f: File) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) {
      setOcrError('Choose a JPG, PNG or WebP bill photograph.');
      return;
    }
    if (f.size > 25 * 1024 * 1024) {
      setOcrError('Choose an image smaller than 25 MB.');
      return;
    }
    setFile(f);
    setBusy(true);
    setOcrError('');
    setStep('review');
    setRaw('');
    setStoredBillId('');
    apply('');
    try {
      const originalId = await saveBill(f);
      if (mounted.current) setStoredBillId(originalId);
      void navigator.storage?.persist?.();
      if (nativeAndroid()) {
        setProgress('Recognising with offline ML Kit');
        const text = await recognizeNativeBill(f);
        if (mounted.current) {
          setRaw(text);
          apply(text);
        }
        return;
      }
      worker.current = await createWorker('eng', 1, {
        workerPath: '/ocr/worker.min.js',
        corePath: '/ocr',
        langPath: '/ocr',
        workerBlobURL: false,
        logger: (m) => {
          if (mounted.current)
            setProgress(`${m.status}${m.progress ? ` · ${Math.round(m.progress * 100)}%` : ''}`);
        },
      });
      const result = await worker.current.recognize(f);
      if (mounted.current) {
        setRaw(result.data.text);
        apply(result.data.text);
        if (result.data.confidence < 70)
          setOcrError(
            'Low-confidence text. Check every value against the original bill. Handwriting may not be recognised correctly.',
          );
      }
    } catch (e) {
      if (mounted.current)
        setOcrError(
          `OCR could not finish: ${(e as Error).message}. You can enter the bill details manually below.`,
        );
    } finally {
      await worker.current?.terminate();
      worker.current = null;
      if (mounted.current) setBusy(false);
    }
  }
  const existing = data.customers.find((c) => c.phone === phoneDigits(phone));
  function changeField(i: number, patch: Partial<MField>) {
    setFields(fields.map((f, j) => (i === j ? { ...f, ...patch } : f)));
    setVerified(false);
  }
  return (
    <div className="page-enter">
      <div className="eyebrow">PAPER RECORDS. DIGITAL POSSIBILITIES.</div>
      <div className="page-heading">
        <div>
          <h1>
            A fresh start for old bills<span className="blue-dot">.</span>
          </h1>
          <p>Scan, review, and bring years of customer history into your workspace.</p>
        </div>
        {step === 'review' && (
          <Button
            variant="secondary"
            disabled={busy || saving}
            onClick={() => {
              if (confirm('Discard this review and scan another bill?')) {
                setStep('capture');
                setFile(undefined);
              }
            }}
          >
            <RefreshCcw size={17} />
            Start over
          </Button>
        )}
      </div>
      <div className="workflow-steps">
        {['Capture a bill', 'Review & verify', 'Save customer history'].map((s, i) => (
          <div
            key={s}
            className={i === (step === 'capture' ? 0 : step === 'review' ? 1 : 2) ? 'active' : ''}
          >
            <span>{i + 1}</span>
            {s}
            {i < 2 && <ArrowRight size={16} />}
          </div>
        ))}
      </div>
      <input
        ref={camera}
        className="sr-only"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void recognize(f);
          e.target.value = '';
        }}
      />
      <input
        ref={upload}
        className="sr-only"
        type="file"
        accept="image/*"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void recognize(f);
          e.target.value = '';
        }}
      />
      {step === 'capture' ? (
        <>
          <ErrorBox error={ocrError} />
          <div className="scan-layout">
            <div className="panel capture-card">
              <div className="scan-visual">
                <div className="scan-corner tl" />
                <div className="scan-corner tr" />
                <div className="scan-corner bl" />
                <div className="scan-corner br" />
                <div className="paper-bill">
                  <ScissorsIcon />
                  <h4>KOTALABS TAILORS</h4>
                  <span>YOUR PERFECT FIT</span>
                  <hr />
                  <i />
                  <i />
                  <i />
                  <div>
                    <i />
                    <i />
                  </div>
                  <i />
                  <hr />
                  <b>Made to measure. Made for you.</b>
                </div>
                <span className="scan-beam" />
              </div>
              <h2>Give your old records a new home.</h2>
              <p>
                A clear photo is all it takes. We’ll find the details.
                <br />
                You make sure they’re right.
              </p>
              <div className="capture-buttons">
                <Button onClick={() => camera.current?.click()}>
                  <Camera size={18} />
                  Open camera
                </Button>
                <Button variant="secondary" onClick={() => upload.current?.click()}>
                  <Upload size={18} />
                  Upload a bill
                </Button>
              </div>
              <small>JPG, PNG or WebP · Up to 25 MB</small>
            </div>
            <aside className="scan-guide panel">
              <span className="quick-icon blue">
                <ScanLine size={23} />
              </span>
              <h2>
                A better scan.
                <br />A better starting point.
              </h2>
              {[
                {
                  n: '01',
                  title: 'Lay the bill flat',
                  text: 'A plain, contrasting surface works best.',
                },
                {
                  n: '02',
                  title: 'Find good lighting',
                  text: 'Avoid shadows, blur and camera flash glare.',
                },
                {
                  n: '03',
                  title: 'Keep all the details in frame',
                  text: 'Make sure names and measurements are visible.',
                },
                {
                  n: '04',
                  title: 'Review every number',
                  text: 'Especially handwritten measurements. Your verification is essential.',
                },
              ].map((t) => (
                <div className="scan-tip" key={t.n}>
                  <b>{t.n}</b>
                  <div>
                    <h3>{t.title}</h3>
                    <p>{t.text}</p>
                  </div>
                </div>
              ))}
              <div className="local-note">
                <ShieldCheck size={21} />
                <p>
                  Private by design
                  <span>
                    Bill photos stay on this device. Never uploaded to Firebase or an OCR service.
                  </span>
                </p>
              </div>
            </aside>
          </div>
          <div className="notice">
            <FileText size={18} />
            <span>
              On-device OCR: ML Kit in the Android app, Tesseract in the browser PWA. English
              printed bills work best; handwriting is best-effort, not guaranteed. Browser models
              are cached after first use.
            </span>
          </div>
        </>
      ) : step === 'review' ? (
        <div className="ocr-review">
          <div className="panel bill-preview">
            <div className="panel-head">
              <h2>Original bill</h2>
              <span className="subtle-pill">
                <ShieldCheck size={13} />
                Local only
              </span>
            </div>
            {url && <img src={url} alt="Original captured bill for verification" />}
            <div className="bill-image-caption">
              <Image size={16} />
              {file?.name}
            </div>
            <details>
              <summary>Extracted text</summary>
              <textarea
                aria-label="Raw OCR text"
                rows={8}
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
              />
              <Button variant="secondary" disabled={busy} onClick={() => apply(raw)}>
                Re-extract from edited text
              </Button>
            </details>
          </div>
          <form
            className="panel review-form"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                if (!verified)
                  throw new Error('Verify the values against the original bill before saving.');
                if (!validPhone(phone)) throw new Error('Enter a valid mobile number.');
                if (!existing && !name.trim()) throw new Error('Enter the customer’s name.');
                if (!fields.some((f) => f.value))
                  throw new Error('Enter at least one measurement.');
                validateFields(fields);
                if (!file) throw new Error('Original bill is missing.');
                const billId = storedBillId || (await saveBill(file));
                const customer: Customer = existing || {
                  ...base('CUS'),
                  name: name.trim(),
                  phone: phoneDigits(phone),
                  address: '',
                  notes: '',
                };
                const measurement: Measurement = {
                  ...base('MSR'),
                  customerId: customer.id,
                  garmentType: garment,
                  unit,
                  date,
                  notes,
                  fields,
                  source: 'bill',
                  billId,
                };
                await batch([
                  ...(existing ? [] : [{ c: 'customers' as const, entity: customer }]),
                  { c: 'measurements', entity: measurement },
                ]);
                void navigator.storage?.persist?.();
                setSavedName(customer.name);
                setStep('done');
                toast('Bill verified and measurements saved');
              });
            }}
          >
            <div className="panel-head">
              <div>
                <h2>Check the details</h2>
                <p>You’re the expert. OCR is just the starting point.</p>
              </div>
              <span className="quick-icon blue">
                <FileText size={19} />
              </span>
            </div>
            <div className="form-body">
              {busy && (
                <div className="notice">
                  <LoaderCircle size={20} className="spin" />
                  <span>
                    Reading your bill…<small className="block">{progress}</small>
                  </span>
                </div>
              )}
              {ocrError && (
                <div className="notice amber">
                  <AlertTriangle size={19} />
                  <span>{ocrError}</span>
                </div>
              )}
              <ErrorBox error={error} />
              <fieldset disabled={busy || saving}>
                <div className="form-grid">
                  <Field label="Customer name *">
                    <input
                      required={!existing}
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        setVerified(false);
                      }}
                    />
                  </Field>
                  <Field label="Mobile number *">
                    <input
                      required
                      type="tel"
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        setVerified(false);
                      }}
                    />
                  </Field>
                </div>
                {existing && (
                  <div className="notice green">
                    <Check size={18} />
                    <span>
                      Existing customer: <b>{existing.name}</b>. A new measurement record will be
                      attached. Their details won’t be overwritten.
                    </span>
                  </div>
                )}
                <div className="form-grid three">
                  <Field label="Garment">
                    <select value={garment} onChange={(e) => setGarment(e.target.value)}>
                      {garments.map((g) => (
                        <option key={g}>{g}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Unit">
                    <select value={unit} onChange={(e) => setUnit(e.target.value as 'in' | 'cm')}>
                      <option value="in">Inches</option>
                      <option value="cm">Centimetres</option>
                    </select>
                  </Field>
                  <Field label="Bill date" hint="Defaults to today if no date is recognised.">
                    <input
                      required
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </Field>
                </div>
                <h3 className="form-subhead">Extracted measurements</h3>
                <div className="ocr-fields">
                  {fields.map((f, i) => (
                    <div key={i}>
                      <input
                        aria-label={`Measurement ${i + 1} label`}
                        value={f.label}
                        onChange={(e) => changeField(i, { label: e.target.value })}
                      />
                      <div className="unit-input">
                        <input
                          aria-label={`${f.label} value`}
                          type="number"
                          step="any"
                          min="0.01"
                          max="1000"
                          value={f.value}
                          placeholder="—"
                          onChange={(e) => changeField(i, { value: e.target.value })}
                        />
                        <span>{unit}</span>
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Remove ${f.label}`}
                        onClick={() => setFields(fields.filter((_, j) => i !== j))}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() =>
                    setFields([
                      ...fields,
                      { label: `Custom ${fields.length + 1}`, value: '', required: false },
                    ])
                  }
                >
                  <Plus size={16} />
                  Add field
                </Button>
                <Field label="Notes / instructions">
                  <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
                </Field>
                <label className="verify-check">
                  <input
                    type="checkbox"
                    checked={verified}
                    onChange={(e) => setVerified(e.target.checked)}
                  />
                  <span>
                    I checked every value against the original bill, including handwritten numbers.
                  </span>
                </label>
                <Button
                  type="submit"
                  className="full"
                  loading={saving}
                  disabled={!verified || busy}
                >
                  <ShieldCheck size={18} />
                  {existing ? 'Save to existing customer' : 'Create customer & save'}
                </Button>
              </fieldset>
            </div>
          </form>
        </div>
      ) : (
        <div className="panel success-panel">
          <div className="success-icon">
            <Check size={36} />
          </div>
          <div className="eyebrow">ONE LESS PAPER RECORD</div>
          <h2>A little history, beautifully preserved.</h2>
          <p>
            Measurements saved for <b>{savedName}</b>.<br />
            The original photograph is safely stored on this device.
          </p>
          <div className="notice">
            Back up bill images from Settings regularly. Clearing browser data or losing this device
            will remove local images.
          </div>
          <Button
            onClick={() => {
              setStep('capture');
              setFile(undefined);
              setVerified(false);
            }}
          >
            <ScanLine size={18} />
            Scan another bill
          </Button>
        </div>
      )}
    </div>
  );
}
function ScissorsIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor">
      <circle cx="6" cy="17" r="3" />
      <circle cx="18" cy="17" r="3" />
      <path d="m8 15 10-13M16 15 6 2" />
    </svg>
  );
}
