import { useEffect, useRef, useState } from 'react';
import { Button, ErrorBox, Field } from '../components/ui';
import { preparePhoto } from './media';
import { useBlobURL } from './Photos';
import { collageLayout, collagePlacement, makeCollage, type CollageTile } from './collage';

function Tile({
  tile,
  index,
  cell,
  disabled,
  onChange,
}: {
  tile: CollageTile;
  index: number;
  cell: number;
  disabled: boolean;
  onChange: (change: Partial<CollageTile>) => void;
}) {
  const url = useBlobURL(tile.file);
  const [dimensions, setDimensions] = useState({ width: 1, height: 1 });
  const position = collagePlacement(dimensions.width, dimensions.height, cell, tile);
  const drag = useRef<{ id: number; x: number; y: number; startX: number; startY: number } | null>(
    null,
  );
  return (
    <>
      <div
        className="nb-collage-tile"
        role="img"
        aria-label={`Move collage photo ${index + 1}`}
        onPointerDown={(e) => {
          if (disabled || drag.current || e.button !== 0) return;
          e.preventDefault();
          drag.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            startX: tile.x,
            startY: tile.y,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const start = drag.current;
          if (!start || start.id !== e.pointerId) return;
          const rect = e.currentTarget.getBoundingClientRect();
          onChange({
            x: Math.max(-1, Math.min(1, start.startX + ((e.clientX - start.x) * 2) / rect.width)),
            y: Math.max(-1, Math.min(1, start.startY + ((e.clientY - start.y) * 2) / rect.height)),
          });
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      >
        {url && (
          <img
            src={url}
            draggable={false}
            alt={`Collage photo ${index + 1}`}
            onLoad={(e) =>
              setDimensions({
                width: e.currentTarget.naturalWidth,
                height: e.currentTarget.naturalHeight,
              })
            }
            style={{
              left: `${(position.x / cell) * 100}%`,
              top: `${(position.y / cell) * 100}%`,
              width: `${(position.width / cell) * 100}%`,
              height: `${(position.height / cell) * 100}%`,
            }}
          />
        )}
      </div>
      <Field label={`Zoom photo ${index + 1}`}>
        <input
          type="range"
          min="1"
          max="4"
          step="0.05"
          value={tile.zoom}
          disabled={disabled}
          onChange={(e) => onChange({ zoom: +e.target.value })}
        />
      </Field>
      <Field label={`Move photo ${index + 1} left or right`}>
        <input
          type="range"
          min="-1"
          max="1"
          step="0.02"
          value={tile.x}
          disabled={disabled}
          onChange={(e) => onChange({ x: +e.target.value })}
        />
      </Field>
      <Field label={`Move photo ${index + 1} up or down`}>
        <input
          type="range"
          min="-1"
          max="1"
          step="0.02"
          value={tile.y}
          disabled={disabled}
          onChange={(e) => onChange({ y: +e.target.value })}
        />
      </Field>
    </>
  );
}
export default function CollageEditor({
  designs,
  active,
  disabled,
  onChange,
  onBusy,
}: {
  designs: File[];
  active: boolean;
  disabled: boolean;
  onChange: (file: File | undefined) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [tiles, setTiles] = useState<CollageTile[]>([]),
    [error, setError] = useState(''),
    [replaceError, setReplaceError] = useState(''),
    [retry, setRetry] = useState(0),
    [file, setFile] = useState<File>(),
    [replacing, setReplacing] = useState(false),
    [generating, setGenerating] = useState(false);
  const upload = useRef<HTMLInputElement>(null),
    replacement = useRef(''),
    lock = useRef(false),
    mounted = useRef(true);
  const url = useBlobURL(file);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    setTiles(designs.map((file) => ({ id: crypto.randomUUID(), file, zoom: 1, x: 0, y: 0 })));
    setFile(undefined);
    onChange(undefined);
  }, [designs]);
  useEffect(() => {
    if (!active || disabled) {
      onBusy(false);
      return;
    }
    if (replacing) {
      onBusy(true);
      return;
    }
    let live = true;
    setGenerating(true);
    onBusy(true);
    setError('');
    const timer = setTimeout(() => {
      void makeCollage(tiles, () => !live)
        .then((result) => {
          if (live) {
            setFile(result);
            onChange(result);
          }
        })
        .catch(() => {
          if (live) {
            setError(
              'The collage could not be prepared. Retry, or remove it to save without a collage.',
            );
            setFile(undefined);
            onChange(undefined);
          }
        })
        .finally(() => {
          if (live) {
            setGenerating(false);
            onBusy(false);
          }
        });
    }, 120);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [tiles, active, retry, disabled, replacing]);
  function change(next: CollageTile[]) {
    onBusy(true);
    onChange(undefined);
    setFile(undefined);
    setTiles(next);
  }
  if (!designs.length) return null;
  return (
    <section className="nb-collage" aria-label="Design collage editor">
      <h3>Design collage</h3>
      <p>
        Only designs and drawings go here. Measurement stays separate. Changes here do not change
        your original photos. The collage and original photos will all be sent together.
      </p>
      <ErrorBox error={error || replaceError} />
      {error && (
        <Button
          variant="secondary"
          disabled={disabled || replacing}
          onClick={() => {
            onBusy(true);
            setRetry((n) => n + 1);
          }}
        >
          Retry collage
        </Button>
      )}
      {generating && <p role="status">Preparing collage…</p>}
      {url && <img className="nb-collage-preview" src={url} alt="Design collage to share" />}
      {!tiles.length && <p>No collage selected. Original photos will still be sent.</p>}
      <div className="nb-actions">
        <Button
          variant="secondary"
          disabled={disabled || replacing}
          onClick={() =>
            change(designs.map((file) => ({ id: crypto.randomUUID(), file, zoom: 1, x: 0, y: 0 })))
          }
        >
          Reset collage
        </Button>
        <Button
          variant="secondary"
          disabled={disabled || replacing || !tiles.length}
          onClick={() => change([])}
        >
          Remove collage
        </Button>
      </div>
      <div className="nb-collage-scroll" aria-label="Scroll collage photos" tabIndex={0}>
        {tiles.map((tile, i) => (
          <article key={tile.id} className="nb-collage-card">
            <h4>Photo {i + 1}</h4>
            <Tile
              tile={tile}
              index={i}
              cell={collageLayout(tiles.length).cell}
              disabled={disabled || replacing}
              onChange={(update) =>
                change(tiles.map((t) => (t.id === tile.id ? { ...t, ...update } : t)))
              }
            />
            <div className="nb-actions">
              <Button
                variant="secondary"
                disabled={disabled || replacing}
                onClick={() => {
                  replacement.current = tile.id;
                  upload.current?.click();
                }}
              >
                Change photo {i + 1}
              </Button>
              <Button
                variant="secondary"
                disabled={disabled || replacing}
                onClick={() => change(tiles.filter((t) => t.id !== tile.id))}
              >
                Remove photo {i + 1}
              </Button>
              <Button
                variant="secondary"
                disabled={disabled || replacing}
                onClick={() =>
                  change(tiles.map((t) => (t.id === tile.id ? { ...t, zoom: 1, x: 0, y: 0 } : t)))
                }
              >
                Fit photo {i + 1}
              </Button>
            </div>
          </article>
        ))}
      </div>
      <input
        hidden
        ref={upload}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Replace collage photo"
        disabled={disabled || replacing}
        onChange={async (e) => {
          const selected = e.target.files?.[0];
          e.target.value = '';
          if (!selected || lock.current) return;
          const id = replacement.current;
          lock.current = true;
          setReplacing(true);
          onBusy(true);
          setReplaceError('');
          setFile(undefined);
          onChange(undefined);
          try {
            const blob = await preparePhoto(selected);
            if (mounted.current)
              change(
                tiles.map((t) =>
                  t.id === id
                    ? {
                        ...t,
                        file: new File([blob], `collage-${crypto.randomUUID()}.jpg`, {
                          type: blob.type,
                        }),
                        zoom: 1,
                        x: 0,
                        y: 0,
                      }
                    : t,
                ),
              );
          } catch (e) {
            if (mounted.current) {
              setReplaceError((e as Error).message);
              onBusy(false);
            }
          } finally {
            lock.current = false;
            if (mounted.current) setReplacing(false);
          }
        }}
      />
    </section>
  );
}
