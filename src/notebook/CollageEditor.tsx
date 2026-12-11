import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Plus, Minus, Maximize, Trash2, RefreshCw } from 'lucide-react';
import { Button, ErrorBox } from '../components/ui';
import { preparePhoto } from './media';
import { useBlobURL } from './Photos';
import { collageLayout, collagePlacement, makeCollage, type CollageTile } from './collage';
import { contactFrame, movePhoto, type Contact, type PhotoTransform } from './collageGestures';

function Photo({
  tile,
  index,
  cell,
  disabled,
  selected,
  onSelect,
  onChange,
}: {
  tile: CollageTile;
  index: number;
  cell: number;
  disabled: boolean;
  selected: boolean;
  onSelect: () => void;
  onChange: (change: Partial<PhotoTransform>) => void;
}) {
  const url = useBlobURL(tile.file);
  const [dimensions, setDimensions] = useState({ width: 1, height: 1 });
  const position = collagePlacement(dimensions.width, dimensions.height, cell, tile);
  return (
    <button
      type="button"
      className={`nb-collage-photo${selected ? ' selected' : ''}`}
      data-collage-photo={tile.id}
      aria-label={`Collage photo ${index + 1}`}
      aria-pressed={selected}
      disabled={disabled}
      onClick={onSelect}
      onKeyDown={(e) => {
        const update: Partial<PhotoTransform> = {};
        if (e.key === 'ArrowLeft') update.x = Math.max(-1, tile.x - 0.05);
        else if (e.key === 'ArrowRight') update.x = Math.min(1, tile.x + 0.05);
        else if (e.key === 'ArrowUp') update.y = Math.max(-1, tile.y - 0.05);
        else if (e.key === 'ArrowDown') update.y = Math.min(1, tile.y + 0.05);
        else if (e.key === '+' || e.key === '=') update.zoom = Math.min(4, tile.zoom + 0.25);
        else if (e.key === '-') update.zoom = Math.max(1, tile.zoom - 0.25);
        else return;
        e.preventDefault();
        onChange(update);
      }}
    >
      {url && (
        <img
          src={url}
          draggable={false}
          alt={`Collage image ${index + 1}`}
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
      <span className="nb-collage-photo-number">{index + 1}</span>
    </button>
  );
}

type Gesture = {
  id: string;
  points: Map<number, Contact>;
  start: PhotoTransform;
  frame: ReturnType<typeof contactFrame>;
  rect: DOMRect;
};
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
    [selected, setSelected] = useState(''),
    [error, setError] = useState(''),
    [inputError, setInputError] = useState(''),
    [retry, setRetry] = useState(0),
    [file, setFile] = useState<File>(),
    [processing, setProcessing] = useState(false),
    [interacting, setInteracting] = useState(false),
    [generating, setGenerating] = useState(false);
  const upload = useRef<HTMLInputElement>(null),
    add = useRef<HTMLInputElement>(null),
    board = useRef<HTMLDivElement>(null),
    replacement = useRef(''),
    lock = useRef(false),
    mounted = useRef(true),
    tilesRef = useRef(tiles),
    gesture = useRef<Gesture | null>(null);
  const url = useBlobURL(file);
  const blocked = disabled || processing || !active;
  const chosen = tiles.find((t) => t.id === selected);
  const layout = collageLayout(tiles.length);
  function change(next: CollageTile[]) {
    tilesRef.current = next;
    onBusy(true);
    onChange(undefined);
    setFile(undefined);
    setTiles(next);
  }
  function update(id: string, next: Partial<PhotoTransform>) {
    change(tilesRef.current.map((t) => (t.id === id ? { ...t, ...next } : t)));
  }
  function endGesture() {
    const current = gesture.current;
    gesture.current = null;
    if (current)
      for (const id of current.points.keys()) {
        if (board.current?.hasPointerCapture(id)) board.current.releasePointerCapture(id);
      }
    setInteracting(false);
  }
  function rebase(g: Gesture) {
    const tile = tilesRef.current.find((t) => t.id === g.id);
    if (tile) g.start = { zoom: tile.zoom, x: tile.x, y: tile.y };
    g.frame = contactFrame([...g.points.values()]);
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    endGesture();
    const next = designs.map((file) => ({ id: crypto.randomUUID(), file, zoom: 1, x: 0, y: 0 }));
    tilesRef.current = next;
    setTiles(next);
    setSelected('');
    setFile(undefined);
    onChange(undefined);
  }, [designs]);
  useEffect(() => {
    if (blocked) endGesture();
  }, [blocked]);
  useEffect(() => {
    if (!active || disabled) {
      onBusy(false);
      return;
    }
    if (processing || interacting) {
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
  }, [tiles, active, retry, disabled, processing, interacting]);

  async function prepare(selectedFiles: File[], replaceId?: string) {
    if (!selectedFiles.length || lock.current || blocked) return;
    lock.current = true;
    setProcessing(true);
    onBusy(true);
    setInputError('');
    setFile(undefined);
    onChange(undefined);
    const added: CollageTile[] = [],
      failures: string[] = [];
    try {
      for (const selectedFile of selectedFiles) {
        if (!mounted.current) return;
        try {
          const blob = await preparePhoto(selectedFile);
          added.push({
            id: replaceId || crypto.randomUUID(),
            file: new File([blob], `collage-${crypto.randomUUID()}.jpg`, { type: blob.type }),
            zoom: 1,
            x: 0,
            y: 0,
          });
        } catch (e) {
          failures.push(`${selectedFile.name}: ${(e as Error).message}`);
        }
      }
      if (!mounted.current) return;
      if (added.length) {
        change(
          replaceId
            ? tilesRef.current.map((t) => (t.id === replaceId ? added[0] : t))
            : [...tilesRef.current, ...added],
        );
        setSelected(added[0].id);
      }
      setInputError(failures.join('\n'));
    } finally {
      lock.current = false;
      if (mounted.current) setProcessing(false);
    }
  }

  return (
    <section className="nb-collage" aria-label="Design collage editor">
      <div className="nb-collage-heading">
        <h3>Design collage</h3>
        <span>
          {tiles.length} photo{tiles.length === 1 ? '' : 's'}
        </span>
      </div>
      <p>
        Tap a photo. Drag to move it. Use two fingers to zoom and move. Measurement stays separate.
      </p>
      <ErrorBox error={error || inputError} />
      {error && (
        <Button
          variant="secondary"
          disabled={blocked}
          onClick={() => {
            onBusy(true);
            setRetry((n) => n + 1);
          }}
        >
          Retry collage
        </Button>
      )}
      <p className="nb-collage-status" role="status">
        {processing
          ? 'Preparing photos…'
          : generating && !interacting
            ? 'Preparing collage…'
            : 'Tap a photo to edit it.'}
      </p>
      {tiles.length > 0 ? (
        <div
          className="nb-collage-board"
          ref={board}
          role="group"
          aria-label="Edit collage photos"
          onPointerDown={(e) => {
            if (blocked || e.button !== 0) return;
            const target = (e.target as HTMLElement).closest<HTMLButtonElement>(
              '[data-collage-photo]',
            );
            if (!target && !gesture.current) return;
            e.preventDefault();
            let g = gesture.current;
            if (!g) {
              const tile = tilesRef.current.find((t) => t.id === target!.dataset.collagePhoto);
              if (!tile) return;
              setSelected(tile.id);
              target!.focus({ preventScroll: true });
              g = {
                id: tile.id,
                points: new Map(),
                start: { zoom: tile.zoom, x: tile.x, y: tile.y },
                frame: { x: 0, y: 0, distance: 0 },
                rect: target!.getBoundingClientRect(),
              };
              gesture.current = g;
            }
            if (g.points.size >= 2) return;
            g.points.set(e.pointerId, { x: e.clientX, y: e.clientY });
            rebase(g);
            e.currentTarget.setPointerCapture(e.pointerId);
            setInteracting(true);
            onBusy(true);
          }}
          onPointerMove={(e) => {
            const g = gesture.current;
            if (blocked || !g?.points.has(e.pointerId)) return;
            g.points.set(e.pointerId, { x: e.clientX, y: e.clientY });
            update(g.id, movePhoto(g.start, g.frame, contactFrame([...g.points.values()]), g.rect));
          }}
          onPointerUp={(e) => {
            const g = gesture.current;
            if (!g?.points.has(e.pointerId)) return;
            g.points.delete(e.pointerId);
            if (g.points.size) rebase(g);
            else {
              gesture.current = null;
              setInteracting(false);
            }
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              e.currentTarget.releasePointerCapture(e.pointerId);
          }}
          onPointerCancel={() => endGesture()}
          onLostPointerCapture={(e) => {
            if (gesture.current?.points.has(e.pointerId)) endGesture();
          }}
        >
          <div className="nb-collage-brand">VASTRA · DESIGNS</div>
          <div
            className="nb-collage-grid"
            style={{ gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))` }}
          >
            {tiles.map((tile, i) => (
              <Photo
                key={tile.id}
                tile={tile}
                index={i}
                cell={layout.cell}
                selected={selected === tile.id}
                disabled={blocked}
                onSelect={() => setSelected(tile.id)}
                onChange={(next) => update(tile.id, next)}
              />
            ))}
          </div>
        </div>
      ) : (
        <p className="nb-collage-empty">
          No collage selected. Add photos below, or send just your original photos.
        </p>
      )}
      {chosen && (
        <div className="nb-collage-selected" role="group" aria-label="Selected photo options">
          <strong>
            Photo {tiles.indexOf(chosen) + 1}{' '}
            <span aria-label="Photo zoom">{Math.round(chosen.zoom * 100)}%</span>
          </strong>
          <div className="nb-actions">
            <Button
              variant="secondary"
              aria-label="Zoom out"
              disabled={blocked || interacting || chosen.zoom <= 1}
              onClick={() => update(chosen.id, { zoom: Math.max(1, chosen.zoom - 0.25) })}
            >
              <Minus size={19} />
            </Button>
            <Button
              variant="secondary"
              aria-label="Zoom in"
              disabled={blocked || interacting || chosen.zoom >= 4}
              onClick={() => update(chosen.id, { zoom: Math.min(4, chosen.zoom + 0.25) })}
            >
              <Plus size={19} />
            </Button>
            <Button
              variant="secondary"
              disabled={blocked || interacting}
              onClick={() => update(chosen.id, { zoom: 1, x: 0, y: 0 })}
            >
              <Maximize size={18} />
              Fit
            </Button>
            <Button
              variant="secondary"
              disabled={blocked || interacting}
              onClick={() => {
                replacement.current = chosen.id;
                upload.current?.click();
              }}
            >
              <RefreshCw size={18} />
              Change photo
            </Button>
            <Button
              variant="secondary"
              disabled={blocked || interacting}
              onClick={() => {
                change(tilesRef.current.filter((t) => t.id !== chosen.id));
                setSelected('');
              }}
            >
              <Trash2 size={18} />
              Delete photo
            </Button>
          </div>
        </div>
      )}
      <button
        type="button"
        className="nb-collage-add"
        disabled={blocked || interacting}
        onClick={() => add.current?.click()}
      >
        <ImagePlus size={28} />
        <strong>Add more photos</strong>
        <span>Choose photos for this collage</span>
      </button>
      <p className="nb-collage-help">
        Your original photos stay unchanged. The finished collage is sent with them.
      </p>
      <details className="nb-collage-more">
        <summary>More collage options</summary>
        <div className="nb-actions">
          <Button
            variant="secondary"
            disabled={blocked || interacting}
            onClick={() => {
              change(
                designs.map((file) => ({ id: crypto.randomUUID(), file, zoom: 1, x: 0, y: 0 })),
              );
              setSelected('');
            }}
          >
            Reset collage
          </Button>
          <Button
            variant="secondary"
            disabled={blocked || interacting || !tiles.length}
            onClick={() => {
              change([]);
              setSelected('');
            }}
          >
            Remove collage
          </Button>
        </div>
      </details>
      {url && (
        <details className="nb-collage-more">
          <summary>View finished collage</summary>
          <img className="nb-collage-preview" src={url} alt="Design collage to share" />
        </details>
      )}
      <input
        hidden
        ref={upload}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Replace collage photo"
        disabled={blocked}
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          void prepare(files, replacement.current);
        }}
      />
      <input
        hidden
        ref={add}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        aria-label="Add more collage photos"
        disabled={blocked}
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          void prepare(files);
        }}
      />
    </section>
  );
}
