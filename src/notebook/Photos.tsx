import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Download, X, ZoomIn, RotateCw } from 'lucide-react';
import { Button, Modal, Field, ErrorBox } from '../components/ui';
import { dateToday, type Measurement, type DesignPhoto } from './model';
import { preparePhoto, saveFile } from './media';
import * as api from './repository';
import { rotateImage } from './rotateImage';
export function useBlobURL(blob?: Blob) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!blob) {
      setUrl('');
      return;
    }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}
export function PhotoView({
  photo,
  onClose,
}: {
  photo: Measurement | DesignPhoto;
  onClose: () => void;
}) {
  const [blob, setBlob] = useState<Blob>(),
    [error, setError] = useState(''),
    [zoom, setZoom] = useState(false);
  const design = !('measurement_date' in photo);
  const url = useBlobURL(blob);
  useEffect(() => {
    let live = true;
    api
      .photoBlob(photo.id, design ? 'designs' : 'measurements')
      .then((b) => {
        if (live) setBlob(b);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [photo.id, design]);
  return (
    <div
      className="nb-photo-full"
      role="dialog"
      aria-modal="true"
      aria-label={design ? 'Saved design photograph' : 'Measurement photograph'}
    >
      <header>
        <div>
          <strong>
            {design
              ? `Saved design ${photo.position + 1}`
              : `Measurement · ${photo.measurement_date}`}
          </strong>
          {!design && <p>{photo.notes}</p>}
        </div>
        <Button
          variant="secondary"
          disabled={!blob}
          onClick={() =>
            blob &&
            saveFile(
              blob,
              design
                ? `design-${photo.position + 1}.${photo.content_type === 'image/png' ? 'png' : 'jpg'}`
                : `measurement-${photo.measurement_date}.jpg`,
            )
          }
        >
          <Download size={19} />
          Download
        </Button>
        <Button variant="secondary" onClick={() => setZoom(!zoom)}>
          <ZoomIn size={19} />
          {zoom ? 'Fit' : 'Zoom'}
        </Button>
        <Button variant="secondary" onClick={onClose}>
          <X size={19} />
          Close
        </Button>
      </header>
      <ErrorBox error={error} />
      <main>
        {url ? (
          <img
            className={zoom ? 'zoomed' : ''}
            src={url}
            alt={
              design
                ? `Saved design ${photo.position + 1}`
                : `Measurement notebook page dated ${photo.measurement_date}`
            }
          />
        ) : (
          !error && <p>Opening private photograph…</p>
        )}
      </main>
    </div>
  );
}
export function PhotoCard({
  photo,
  onClick,
  selected = false,
}: {
  photo: Measurement;
  onClick: () => void;
  selected?: boolean;
}) {
  const ref = useRef<HTMLButtonElement>(null),
    [blob, setBlob] = useState<Blob>(),
    [error, setError] = useState(false);
  const url = useBlobURL(blob);
  useEffect(() => {
    let live = true;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        observer.disconnect();
        api
          .photoBlob(photo.id)
          .then((b) => {
            if (live) setBlob(b);
          })
          .catch(() => {
            if (live) setError(true);
          });
      }
    });
    if (ref.current) observer.observe(ref.current);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [photo.id]);
  return (
    <button
      ref={ref}
      className={`nb-photo-card ${selected ? 'selected' : ''}`}
      onClick={onClick}
      aria-pressed={selected}
    >
      <div>
        {url ? (
          <img src={url} alt="Measurement notebook page" />
        ) : (
          <span>{error ? 'Tap to retry viewing' : 'Private photograph'}</span>
        )}
      </div>
      <b>{photo.measurement_date}</b>
      <small>{photo.notes || 'Measurement photograph'}</small>
      {selected && <strong>Selected</strong>}
    </button>
  );
}
export function PhotoCapture({
  customerId,
  onSaved,
  onClose,
}: {
  customerId: string;
  onSaved: (p: Measurement) => void;
  onClose: () => void;
}) {
  const camera = useRef<HTMLInputElement>(null),
    gallery = useRef<HTMLInputElement>(null),
    request = useRef(crypto.randomUUID()),
    picking = useRef(0),
    processing = useRef(false),
    mounted = useRef(true),
    original = useRef<File | undefined>(undefined),
    turns = useRef(0);
  const [blob, setBlob] = useState<Blob>(),
    [date, setDate] = useState(dateToday()),
    [notes, setNotes] = useState(''),
    [legible, setLegible] = useState(false),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState(0),
    [error, setError] = useState(''),
    [locked, setLocked] = useState(false),
    [rotating, setRotating] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const url = useBlobURL(blob);
  useEffect(() => {
    if (!blob) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [blob]);
  async function pick(file?: File) {
    if (!file || processing.current) return;
    processing.current = true;
    const current = ++picking.current;
    setError('');
    setBusy(true);
    try {
      const prepared = await preparePhoto(file);
      if (current !== picking.current || !mounted.current) return;
      original.current = new File([prepared], 'measurement.jpg', { type: prepared.type });
      turns.current = 0;
      setBlob(prepared);
      request.current = crypto.randomUUID();
      setLocked(false);
      setLegible(false);
      setProgress(0);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      processing.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function rotate() {
    if (!original.current || processing.current || locked) return;
    processing.current = true;
    setBusy(true);
    setRotating(true);
    setError('');
    try {
      const next = (turns.current + 1) % 4;
      const rotated = await rotateImage(original.current, next);
      if (!mounted.current) return;
      turns.current = next;
      setBlob(rotated);
      setLegible(false);
      setProgress(0);
      request.current = crypto.randomUUID();
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
    } finally {
      processing.current = false;
      if (mounted.current) {
        setBusy(false);
        setRotating(false);
      }
    }
  }
  async function save() {
    if (!blob || processing.current) return;
    processing.current = true;
    setBusy(true);
    setLocked(true);
    setError('');
    try {
      const result = await api.uploadPhoto(
        request.current,
        blob,
        { customer_id: customerId, measurement_date: date, notes: notes.trim() },
        setProgress,
      );
      onSaved(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      processing.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const close = () => {
    if (!processing.current && (!blob || confirm('Discard this unsaved photograph preview?')))
      onClose();
  };
  return (
    <Modal
      title="Add measurement photograph"
      subtitle="Photograph the customer’s notebook page. No measurements to type."
      onClose={close}
      wide
    >
      <div className="nb-form">
        <ErrorBox error={error} />
        <div className="nb-actions">
          <Button disabled={busy} onClick={() => camera.current?.click()}>
            <Camera size={20} />
            Open camera
          </Button>
          <Button disabled={busy} variant="secondary" onClick={() => gallery.current?.click()}>
            <ImagePlus size={20} />
            {blob ? 'Replace photograph' : 'Choose from gallery'}
          </Button>
        </div>
        <input
          hidden
          ref={camera}
          disabled={busy}
          aria-label="Capture measurement photograph"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <input
          hidden
          ref={gallery}
          disabled={busy}
          aria-label="Choose measurement photograph"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {rotating && <p role="status">Rotating photo…</p>}
        {url && (
          <>
            <img className="nb-photo-preview" src={url} alt="Photograph preview before upload" />
            <Button
              variant="secondary"
              disabled={busy || locked}
              aria-label="Rotate measurement photo"
              onClick={() => void rotate()}
            >
              <RotateCw size={20} />
              Rotate
            </Button>
            <p>
              Tap Rotate to turn the photo right by 90°. Four taps return it to the original view.
            </p>
            <p>
              {Math.round(blob!.size / 1024)} KB · Check every handwritten line is readable. The
              previous photographs will stay unchanged.
            </p>
            <Field label="Measurement date">
              <input
                type="date"
                required
                min="1900-01-01"
                max="2100-12-31"
                value={date}
                disabled={busy || locked}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
            <Field label="Notes (optional)">
              <textarea
                rows={2}
                value={notes}
                maxLength={2000}
                disabled={busy || locked}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>
            <label className="nb-check">
              <input
                type="checkbox"
                checked={legible}
                disabled={busy || locked}
                onChange={(e) => setLegible(e.target.checked)}
              />
              I can read the notebook page clearly.
            </label>
            {progress > 0 && (
              <label>
                Upload progress <progress value={progress} max={100} />
                {progress < 100 ? 'Confirming secure save…' : 'Saved'}
              </label>
            )}
            <Button
              loading={busy}
              disabled={!legible || !date || !api.photoServiceReady}
              onClick={() => void save()}
            >
              Save measurement photograph
            </Button>
            {locked && !busy && (
              <p>
                The save may have reached storage. Retry with the same details to avoid duplicates,
                or replace the photograph to start a new entry.
              </p>
            )}
          </>
        )}
        {!api.photoServiceReady && (
          <p role="alert">
            Private photo storage must be connected before photographs can be saved.
          </p>
        )}
      </div>
    </Modal>
  );
}
