import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, RotateCw } from 'lucide-react';
import { Button, ErrorBox } from '../components/ui';
import { preparePhoto } from './media';
import { useBlobURL } from './Photos';
import Canvas from './Canvas';
import { rotateImage } from './rotateImage';

export function DesignPreview({ file, alt }: { file: File; alt: string }) {
  const url = useBlobURL(file);
  return url ? <img className="nb-design-small" src={url} alt={alt} /> : null;
}

export default function Designs({
  active,
  files,
  onChange,
  onBusy,
}: {
  active: boolean;
  files: File[];
  onChange: (files: File[]) => void;
  onBusy: (busy: boolean) => void;
}) {
  const gallery = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null),
    locked = useRef(false),
    mounted = useRef(true);
  const rotations = useRef(new WeakMap<File, { source: File; turns: number }>());
  const [rotating, setRotating] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function add(selected: File[]) {
    if (!selected.length || locked.current) return;
    locked.current = true;
    setBusy(true);
    onBusy(true);
    setError('');
    const added: File[] = [],
      failures: string[] = [];
    // Process sequentially to avoid decoding several full camera photographs at once.
    for (const file of selected) {
      if (!mounted.current) return;
      try {
        const blob = await preparePhoto(file);
        added.push(new File([blob], `design-${crypto.randomUUID()}.jpg`, { type: blob.type }));
      } catch (e) {
        failures.push(`${file.name}: ${(e as Error).message}`);
      }
    }
    if (!mounted.current) return;
    if (added.length) onChange([...files, ...added]);
    setError(failures.join('\n'));
    locked.current = false;
    setBusy(false);
    onBusy(false);
  }
  async function rotate(file: File) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setRotating(true);
    onBusy(true);
    setError('');
    try {
      const previous = rotations.current.get(file) || { source: file, turns: 0 };
      const turns = (previous.turns + 1) % 4;
      // Always render from the original file, avoiding repeated JPEG compression.
      const rotated = await rotateImage(previous.source, turns);
      if (!mounted.current) return;
      rotations.current.set(rotated, { source: previous.source, turns });
      onChange(files.map((f) => (f === file ? rotated : f)));
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
    } finally {
      locked.current = false;
      if (mounted.current) {
        setBusy(false);
        setRotating(false);
        onBusy(false);
      }
    }
  }
  return (
    <>
      <p>
        Select several gallery images at once, or take photos one at a time. Each new photo is added
        to your selection. Selected images and drawings will be stored privately when you save the
        order. Link that order to a bill to view the designs later.
      </p>
      <p>Tap Rotate to turn a design right by 90°. Four taps return it to the original view.</p>
      <ErrorBox error={error} />
      <div className="nb-actions">
        <Button variant="secondary" disabled={busy} onClick={() => gallery.current?.click()}>
          <ImagePlus size={20} />
          Choose design images
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => camera.current?.click()}>
          <Camera size={20} />
          Take design photo
        </Button>
      </div>
      <input
        hidden
        ref={gallery}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        aria-label="Choose design images"
        disabled={busy}
        onChange={(e) => {
          const selected = Array.from(e.target.files || []);
          e.target.value = '';
          void add(selected);
        }}
      />
      <input
        hidden
        ref={camera}
        type="file"
        capture="environment"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Take design photo"
        disabled={busy}
        onChange={(e) => {
          const selected = Array.from(e.target.files || []);
          e.target.value = '';
          void add(selected);
        }}
      />
      {busy && <p role="status">{rotating ? 'Rotating design…' : 'Preparing design images…'}</p>}
      <p role="status">
        {files.length} design image{files.length === 1 ? '' : 's'} selected
      </p>
      <div className="nb-photo-grid">
        {files.map((file, i) => (
          <div key={file.name}>
            <DesignPreview file={file} alt={`Selected design ${i + 1}`} />
            <div className="nb-actions">
              <Button
                variant="secondary"
                disabled={busy}
                aria-label={`Rotate design ${i + 1}`}
                onClick={() => void rotate(file)}
              >
                <RotateCw size={20} />
                Rotate
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => onChange(files.filter((f) => f !== file))}
              >
                Remove design {i + 1}
              </Button>
            </div>
          </div>
        ))}
      </div>
      <fieldset disabled={busy} className="nb-design-drawing">
        <legend>Or draw a design</legend>
        <Canvas
          active={active && !busy}
          onUse={(blob) =>
            onChange([
              ...files,
              new File([blob], `design-${crypto.randomUUID()}.png`, { type: 'image/png' }),
            ])
          }
        />
      </fieldset>
    </>
  );
}
