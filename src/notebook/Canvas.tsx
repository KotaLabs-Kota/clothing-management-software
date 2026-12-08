import { useEffect, useRef, useState } from 'react';
import { Pencil, Eraser, Undo2, Redo2, Trash2, Download, ImagePlus } from 'lucide-react';
import { Button, ErrorBox } from '../components/ui';
import { saveFile, preparePhoto } from './media';
import { inkPath, inkPoint, type InkStroke as Stroke } from './ink';
type Snapshot = { strokes: Stroke[]; background?: HTMLImageElement };
export default function Canvas({
  onUse,
  active = true,
}: {
  onUse: (blob: Blob) => void;
  active?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    upload = useRef<HTMLInputElement>(null),
    gesture = useRef<{ id: number; stroke: Stroke } | null>(null),
    history = useRef<Snapshot[]>([{ strokes: [] }]),
    index = useRef(0),
    revision = useRef(0),
    frame = useRef(0),
    committed = useRef<HTMLCanvasElement | null>(null),
    working = useRef<HTMLCanvasElement | null>(null),
    rendered = useRef<Snapshot | null>(null),
    paths = useRef(new WeakMap<Stroke, Path2D>());
  const [version, setVersion] = useState(0),
    [tool, setTool] = useState<'pen' | 'eraser'>('pen'),
    [color, setColor] = useState('#17324d'),
    [size, setSize] = useState(4),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [drawing, setDrawing] = useState(false);
  const current = () => history.current[index.current];
  function paint(ctx: CanvasRenderingContext2D, stroke: Stroke, complete = true) {
    ctx.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over';
    ctx.fillStyle = stroke.color;
    let path = complete ? paths.current.get(stroke) : undefined;
    if (!path) {
      path = new Path2D(inkPath(stroke, complete));
      if (complete) paths.current.set(stroke, path);
    }
    ctx.fill(path);
  }
  function render() {
    const c = canvas.current;
    if (!c) return;
    const layer = (committed.current ||= document.createElement('canvas'));
    const live = (working.current ||= document.createElement('canvas'));
    // Reuse backing canvases and completed geometry; never replay all old ink per pointer move.
    for (const surface of [layer, live]) {
      if (surface.width !== c.width || surface.height !== c.height) {
        surface.width = c.width;
        surface.height = c.height;
        rendered.current = null;
      }
    }
    const scale = c.width / 1000;
    if (rendered.current !== current()) {
      // CPU-backed ink surfaces avoid deferred-source artifacts when undo clears a cached layer.
      const ink = layer.getContext('2d', { willReadFrequently: true })!;
      ink.setTransform(1, 0, 0, 1, 0, 0);
      ink.clearRect(0, 0, c.width, c.height);
      ink.setTransform(scale, 0, 0, scale, 0, 0);
      for (const stroke of current().strokes) paint(ink, stroke);
      rendered.current = current();
    }
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    const bg = current().background;
    if (bg) {
      const ratio = Math.min(c.width / bg.width, c.height / bg.height);
      ctx.drawImage(
        bg,
        (c.width - bg.width * ratio) / 2,
        (c.height - bg.height * ratio) / 2,
        bg.width * ratio,
        bg.height * ratio,
      );
    }
    if (gesture.current) {
      const ink = live.getContext('2d', { willReadFrequently: true })!;
      ink.setTransform(1, 0, 0, 1, 0, 0);
      ink.globalCompositeOperation = 'source-over';
      ink.clearRect(0, 0, c.width, c.height);
      ink.drawImage(layer, 0, 0);
      ink.setTransform(scale, 0, 0, scale, 0, 0);
      paint(ink, gesture.current.stroke, false);
      ctx.drawImage(live, 0, 0);
    } else ctx.drawImage(layer, 0, 0);
  }
  function scheduleRender() {
    if (!frame.current)
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        render();
      });
  }
  function flush() {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    render();
  }
  function commit(s: Snapshot) {
    history.current = [...history.current.slice(0, index.current + 1), s].slice(-60);
    index.current = history.current.length - 1;
    revision.current++;
    setVersion((v) => v + 1);
    flush();
  }
  useEffect(() => {
    render();
  }, [version]);
  useEffect(() => {
    if (!active) {
      gesture.current = null;
      setDrawing(false);
      flush();
    }
  }, [active]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (revision.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  function collect(e: React.PointerEvent<HTMLCanvasElement>, end = false) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const samples = e.nativeEvent.getCoalescedEvents?.() || [];
    // Some browsers return an empty coalesced list. Include the dispatched endpoint too.
    for (const sample of [...samples, e.nativeEvent]) {
      if (g.stroke.points.length >= 20000) break;
      const next = inkPoint(sample, rect);
      const last = g.stroke.points[g.stroke.points.length - 1];
      if (end) next[2] = last[2]; // pointerup pressure is zero, not the last written pressure.
      if (Math.hypot(next[0] - last[0], next[1] - last[1]) > 0.1) g.stroke.points.push(next);
    }
  }
  function finish(e: React.PointerEvent<HTMLCanvasElement>, cancel = false) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    if (!cancel) collect(e, true);
    gesture.current = null;
    setDrawing(false);
    if (!cancel) commit({ ...current(), strokes: [...current().strokes, g.stroke] });
    else flush();
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
  }
  async function png() {
    flush();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.current!.toBlob(resolve, 'image/png'),
    );
    if (!blob) throw new Error('The drawing could not be prepared.');
    return blob;
  }
  async function use(download = false) {
    if (!active || busy || gesture.current) return;
    try {
      const blob = await png();
      if (download) saveFile(blob, 'KotaLabs-drawing.png');
      else onUse(blob);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function photograph(file?: File) {
    if (!file || !active || busy || gesture.current) return;
    setBusy(true);
    setError('');
    try {
      const b = await preparePhoto(file),
        u = URL.createObjectURL(b);
      try {
        const image = new Image();
        image.src = u;
        await image.decode();
        commit({ ...current(), background: image });
      } finally {
        URL.revokeObjectURL(u);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="nb-canvas-panel">
      <fieldset
        className="nb-canvas-tools"
        aria-label="Drawing tools"
        disabled={!active || busy || drawing}
      >
        <Button
          aria-pressed={tool === 'pen'}
          variant={tool === 'pen' ? 'primary' : 'secondary'}
          onClick={() => setTool('pen')}
        >
          <Pencil size={20} />
          Pen
        </Button>
        <Button
          aria-pressed={tool === 'eraser'}
          variant={tool === 'eraser' ? 'primary' : 'secondary'}
          onClick={() => setTool('eraser')}
        >
          <Eraser size={20} />
          Eraser
        </Button>
        <Button
          variant="secondary"
          disabled={!index.current || busy}
          onClick={() => {
            index.current--;
            revision.current++;
            setVersion((v) => v + 1);
          }}
        >
          <Undo2 size={20} />
          Undo
        </Button>
        <Button
          variant="secondary"
          disabled={index.current === history.current.length - 1 || busy}
          onClick={() => {
            index.current++;
            revision.current++;
            setVersion((v) => v + 1);
          }}
        >
          <Redo2 size={20} />
          Redo
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            if (confirm('Clear the drawing and temporary photograph? You can undo this.'))
              commit({ strokes: [] });
          }}
        >
          <Trash2 size={20} />
          Clear
        </Button>
        <label>
          Pen colour
          <input
            type="color"
            aria-label="Pen colour"
            value={color}
            onChange={(e) => setColor(e.target.value)}
          />
        </label>
        <label>
          Thickness · {size}
          <input
            type="range"
            aria-label="Pen thickness"
            min="1"
            max="24"
            value={size}
            onChange={(e) => setSize(+e.target.value)}
          />
        </label>
      </fieldset>
      <ErrorBox error={error} />
      <canvas
        ref={canvas}
        width={1400}
        height={1680}
        aria-label="Blank drawing canvas"
        onPointerDown={(e) => {
          if (!active || gesture.current || busy || e.button !== 0) return;
          e.preventDefault();
          gesture.current = {
            id: e.pointerId,
            stroke: {
              points: [inkPoint(e.nativeEvent, e.currentTarget.getBoundingClientRect())],
              pen: e.pointerType === 'pen',
              color,
              size: tool === 'eraser' ? size * 4 : size,
              erase: tool === 'eraser',
            },
          };
          setDrawing(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          scheduleRender();
        }}
        onPointerMove={(e) => {
          if (gesture.current?.id === e.pointerId) {
            collect(e);
            scheduleRender();
          }
        }}
        onPointerUp={(e) => finish(e)}
        onPointerCancel={(e) => finish(e, true)}
        onLostPointerCapture={(e) => {
          if (gesture.current) finish(e, true);
        }}
      />
      <p>
        Write with a finger, mouse or stylus. A stylus gives better control. Use this design to add
        the drawing to your order. Only selected designs are uploaded when you save the order.
      </p>
      <fieldset
        className="nb-actions nb-canvas-actions"
        aria-label="Drawing image actions"
        disabled={!active || busy || drawing}
      >
        <Button variant="secondary" loading={busy} onClick={() => upload.current?.click()}>
          <ImagePlus size={20} />
          Add design photo
        </Button>
        <Button variant="secondary" onClick={() => void use(true)}>
          <Download size={20} />
          Download image
        </Button>
        <Button onClick={() => void use()}>Use this design</Button>
      </fieldset>
      <input
        hidden
        disabled={!active || busy || drawing}
        ref={upload}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Upload temporary design photograph"
        onChange={(e) => {
          void photograph(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </section>
  );
}
