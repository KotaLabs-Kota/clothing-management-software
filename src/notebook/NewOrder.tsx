import { useHistory } from './queries';
import { useEffect, useRef, useState, useImperativeHandle, type Ref } from 'react';
import { Mic, MicOff, Camera, ArrowLeft, ArrowRight } from 'lucide-react';
import { Button, Field, ErrorBox } from '../components/ui';
import { CustomerPicker } from './Customers';
import type { Customer, Measurement, Order } from './model';
import { dateToday, orderText } from './model';
import * as api from './repository';
import { PhotoCard, PhotoCapture, PhotoView, useBlobURL } from './Photos';
import Designs, { DesignPreview } from './Designs';
import CollageEditor from './CollageEditor';
import { SharePanel } from './Documents';
function Instructions({ value, onChange }: { value: string; onChange: (s: string) => void }) {
  const [listening, setListening] = useState(false),
    [error, setError] = useState(''),
    [language, setLanguage] = useState('en-IN');
  const recognition = useRef<any>(null);
  const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  useEffect(
    () => () => {
      if (recognition.current) {
        recognition.current.onresult = null;
        recognition.current.onend = null;
        recognition.current.onerror = null;
        recognition.current.abort();
      }
    },
    [],
  );
  function voice() {
    if (listening) {
      recognition.current?.stop();
      return;
    }
    try {
      const initial = value;
      const r = new Speech();
      recognition.current = r;
      r.lang = language;
      r.continuous = true;
      r.interimResults = true;
      r.onresult = (e: any) => {
        let speech = '';
        for (let i = 0; i < e.results.length; i++) speech += e.results[i][0].transcript + ' ';
        onChange((initial + (initial ? '\n' : '') + speech).slice(0, 4000));
      };
      r.onerror = () => {
        setError(
          'Voice typing is unavailable or permission was denied. You can type and edit your instructions below.',
        );
        setListening(false);
      };
      r.onend = () => setListening(false);
      r.start();
      setError('');
      setListening(true);
    } catch {
      setError('Voice typing is unavailable. Please type your instructions.');
    }
  }
  return (
    <>
      <h2>Instructions / notes</h2>
      <p>
        Type instructions, or use voice typing if your device supports it. Review the words before
        sharing.
      </p>
      {Speech ? (
        <div className="nb-actions">
          <Button variant="secondary" onClick={voice}>
            {listening ? <MicOff size={20} /> : <Mic size={20} />}{' '}
            {listening ? 'Stop voice typing' : 'Use microphone'}
          </Button>
          <label>
            Voice language{' '}
            <select
              value={language}
              disabled={listening}
              onChange={(e) => setLanguage(e.target.value)}
            >
              <option value="en-IN">English (India)</option>
              <option value="hi-IN">Hindi</option>
            </select>
          </label>
          <small>Voice typing may use your browser/device’s online speech service.</small>
        </div>
      ) : (
        <p>
          Voice typing is not available here. You can type below or use your keyboard’s microphone.
        </p>
      )}
      <ErrorBox error={error} />
      <Field label="Stitching instructions">
        <textarea
          rows={7}
          maxLength={4000}
          value={value}
          readOnly={listening}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Please stitch according to the attached measurement. Keep fitting slightly loose."
        />
      </Field>
    </>
  );
}
export default function NewOrder({
  resetRef,
  initial,
  active,
  onFresh,
}: {
  resetRef?: Ref<{ reset: () => boolean }>;
  initial?: Customer;
  active: boolean;
  onFresh: () => void;
}) {
  const [step, setStep] = useState(initial ? 2 : 1),
    [customer, setCustomer] = useState<Customer | undefined>(initial),
    [page, setPage] = useState(0),
    [measurement, setMeasurement] = useState<Measurement>(),
    [view, setView] = useState<Measurement>(),
    [capture, setCapture] = useState(false),
    [designs, setDesigns] = useState<File[]>([]),
    [designBusy, setDesignBusy] = useState(false),
    [collage, setCollage] = useState<File>(),
    [collageBusy, setCollageBusy] = useState(false),
    [saveLocked, setSaveLocked] = useState(false),
    [date, setDate] = useState(dateToday()),
    [notes, setNotes] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [files, setFiles] = useState<File[]>([]),
    [preparing, setPreparing] = useState(false),
    [saveProgress, setSaveProgress] = useState(''),
    [saved, setSaved] = useState<Order>();
  function reset() {
    if (busy || designBusy || collageBusy || preparing) return false;
    if (
      !saved &&
      customer &&
      !confirm('Start a new order? Unsaved notes and temporary designs will be discarded.')
    )
      return false;
    onFresh();
    return true;
  }
  useImperativeHandle(resetRef, () => ({ reset }));
  const request = useRef(crypto.randomUUID()),
    designIds = useRef(new WeakMap<File, string>());
  const measurementQuery = useHistory<Measurement>(
    'measurements',
    customer?.id,
    page,
    active && step === 2,
  );
  const photos = measurementQuery.rows,
    hasMore = measurementQuery.hasMore;
  useEffect(() => {
    setMeasurement(undefined);
    setPage(0);
  }, [customer?.id]);
  useEffect(() => {
    if (step !== 5 || !measurement) return;
    let live = true;
    setFiles([]);
    setPreparing(true);
    setError('');
    api
      .photoBlob(measurement.id)
      .then((blob) => {
        if (live)
          setFiles([
            new File([blob], `measurement-${measurement.measurement_date}.jpg`, {
              type: 'image/jpeg',
            }),
            ...designs,
            ...(collage ? [collage] : []),
          ]);
      })
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setPreparing(false);
      });
    return () => {
      live = false;
    };
  }, [step, measurement?.id, designs, collage]);
  useEffect(() => {
    if (!customer || saved) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [customer, saved]);
  return (
    <>
      <div className="nb-heading nb-page-intro">
        <div>
          <span className="nb-eyebrow">ADD AN ORDER</span>
          <h1>New Order</h1>
          <p>Choose a customer, add photos and notes, then save the order.</p>
        </div>
        <Button
          variant="secondary"
          disabled={busy || designBusy || (step === 5 && collageBusy)}
          onClick={() => reset()}
        >
          Start new order
        </Button>
      </div>
      <div className="nb-steps" aria-label="Order steps">
        {['Customer', 'Measurement photo', 'Design (optional)', 'Instructions', 'Preview'].map(
          (s, i) => (
            <span key={s} aria-current={step === i + 1 ? 'step' : undefined}>
              {i + 1}. {s}
            </span>
          ),
        )}
      </div>
      <ErrorBox error={error || measurementQuery.error} />
      <section className="nb-panel">
        {step === 1 && (
          <>
            <h2>Select customer</h2>
            <CustomerPicker
              active={active && step === 1}
              value={customer}
              onPick={(c) => {
                if (c.id !== customer?.id) {
                  setCustomer(c);
                  setDesigns([]);
                }
                setStep(2);
              }}
            />
          </>
        )}
        {step === 2 && customer && (
          <>
            <div className="nb-heading">
              <div>
                <h2>{customer.name} · Measurement photograph</h2>
                <p>{customer.phone}</p>
              </div>
              <Button onClick={() => setCapture(true)}>
                <Camera size={20} />
                Add measurement photo
              </Button>
            </div>
            <p>
              Select a previous notebook photograph or add a new one. Nothing older is replaced.
            </p>
            {measurementQuery.loading && <p>Loading measurement history…</p>}
            <div className="nb-photo-grid">
              {photos.map((p) => (
                <div key={p.id}>
                  <PhotoCard
                    photo={p}
                    selected={measurement?.id === p.id}
                    onClick={() => setMeasurement(p)}
                  />
                  <Button variant="secondary" onClick={() => setView(p)}>
                    View full photograph
                  </Button>
                </div>
              ))}
            </div>
            {!photos.length && !measurementQuery.loading && (
              <p>No saved measurement photographs yet.</p>
            )}
            {hasMore && (
              <Button
                variant="secondary"
                loading={measurementQuery.loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Load older photographs
              </Button>
            )}
          </>
        )}
        <div hidden={step !== 3}>
          <h2>Design (optional)</h2>
          <Designs
            key={customer?.id}
            active={active && step === 3}
            files={designs}
            onChange={setDesigns}
            onBusy={setDesignBusy}
          />
          <Button disabled={designBusy} onClick={() => setStep(4)}>
            {designs.length ? 'Continue with designs' : 'Skip design'}
          </Button>
        </div>
        {step === 4 && (
          <>
            <Instructions value={notes} onChange={setNotes} />
            <Field label="Order date">
              <input
                type="date"
                required
                min="1900-01-01"
                max="2100-12-31"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
          </>
        )}
        <div hidden={step !== 5}>
          <CollageEditor
            key={customer?.id}
            designs={designs}
            active={active && step === 5}
            disabled={busy || !!saved || saveLocked}
            onChange={setCollage}
            onBusy={setCollageBusy}
          />
        </div>
        {step === 5 && customer && measurement && (
          <>
            <h2>Check before sharing</h2>
            <p>
              <b>{customer.name}</b> · {customer.phone} · {customer.customer_code}
            </p>
            <p>Order date: {date}</p>
            <div className="nb-preview-photos">
              <button onClick={() => setView(measurement)}>
                View measurement photograph · {measurement.measurement_date}
              </button>
              {files[0] && <AttachmentPreview file={files[0]} />}
              {designs.map((file, i) => (
                <DesignPreview key={file.name} file={file} alt={`Design to share ${i + 1}`} />
              ))}
            </div>
            <h3>Instructions</h3>
            <p className="nb-prewrap">
              {notes || 'Please follow the attached measurement photograph.'}
            </p>
            {!saved ? (
              <>
                <p>
                  Save the order and its selected designs before opening WhatsApp. Link this order
                  when creating a bill to see these designs later.
                </p>
                <Button
                  loading={busy || preparing || collageBusy}
                  disabled={!files.length || collageBusy}
                  onClick={async () => {
                    if (busy || preparing || collageBusy) return;
                    setBusy(true);
                    setSaveLocked(true);
                    setError('');
                    try {
                      setSaved(
                        await api.saveOrderDesigns(
                          request.current,
                          customer.id,
                          measurement.id,
                          date,
                          notes,
                          [...designs, ...(collage ? [collage] : [])].map((file) => {
                            let id = designIds.current.get(file);
                            if (!id) {
                              id = crypto.randomUUID();
                              designIds.current.set(file, id);
                            }
                            return { id, file };
                          }),
                          setSaveProgress,
                        ),
                      );
                    } catch (e) {
                      setError((e as Error).message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Save order
                </Button>
                {busy && saveProgress && <p role="status">{saveProgress}</p>}
                {error && designs.length > 0 && (
                  <p>
                    Keep this screen open and retry. Completed uploads are reused; the order is only
                    confirmed after every selected design is linked.
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="nb-notice" role="status">
                  Order {saved.order_number} saved. No WhatsApp delivery is recorded.
                </p>
                <SharePanel
                  text={orderText({ customer_code: customer.customer_code }, date, notes)}
                  files={files}
                  busy={preparing || collageBusy}
                />
              </>
            )}
          </>
        )}
        {!saved && (
          <div className="nb-wizard-actions">
            {step > 1 && (
              <Button
                variant="secondary"
                disabled={busy || designBusy || saveLocked || (step === 5 && collageBusy)}
                onClick={() => setStep((s) => s - 1)}
              >
                <ArrowLeft size={20} />
                Back
              </Button>
            )}
            {step < 5 && step !== 3 && (
              <Button
                disabled={
                  busy ||
                  (step === 1 && !customer) ||
                  (step === 2 && !measurement) ||
                  (step === 4 && !date)
                }
                onClick={() => setStep((s) => s + 1)}
              >
                {step === 4 ? 'Preview' : 'Next'}
                <ArrowRight size={20} />
              </Button>
            )}
          </div>
        )}
      </section>
      {capture && customer && (
        <PhotoCapture
          customerId={customer.id}
          onClose={() => setCapture(false)}
          onSaved={(p) => {
            setMeasurement(p);
            setCapture(false);
          }}
        />
      )}
      {view && <PhotoView photo={view} onClose={() => setView(undefined)} />}
    </>
  );
}
function AttachmentPreview({ file }: { file: File }) {
  const url = useBlobURL(file);
  return url ? <img src={url} alt="Measurement photograph to share" /> : null;
}
