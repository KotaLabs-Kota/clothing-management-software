import { useEffect, useRef, useState } from 'react';
import { Pencil, Eraser, Undo2, Redo2, Trash2, Download, ImagePlus } from 'lucide-react';
import { Button, ErrorBox } from '../components/ui';
import { saveFile, preparePhoto } from './media';
type Point = { x: number; y: number; p: number };
type Stroke = { points: Point[]; color: string; size: number; erase: boolean };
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
    revision = useRef(0);
  const [version, setVersion] = useState(0),
    [tool, setTool] = useState<'pen' | 'eraser'>('pen'),
    [color, setColor] = useState('#17324d'),
    [size, setSize] = useState(4),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const current = () => history.current[index.current];
  function render() {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    const bg = current().background;
    if (bg) {
      const scale = Math.min(c.width / bg.width, c.height / bg.height);
      ctx.drawImage(
        bg,
        (c.width - bg.width * scale) / 2,
        (c.height - bg.height * scale) / 2,
        bg.width * scale,
        bg.height * scale,
      );
    }
    const layer = document.createElement('canvas');
    layer.width = c.width;
    layer.height = c.height;
    const ink = layer.getContext('2d')!;
    for (const stroke of [
      ...current().strokes,
      ...(gesture.current ? [gesture.current.stroke] : []),
    ]) {
      ink.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over';
      ink.strokeStyle = stroke.color;
      ink.fillStyle = stroke.color;
      ink.lineCap = 'round';
      ink.lineJoin = 'round';
      if (stroke.points.length === 1) {
        const p = stroke.points[0];
        ink.beginPath();
        ink.arc(p.x, p.y, stroke.size / 2, 0, Math.PI * 2);
        ink.fill();
      }
      for (let i = 1; i < stroke.points.length; i++) {
        const a = stroke.points[i - 1],
          b = stroke.points[i];
        ink.lineWidth = stroke.size * (0.5 + b.p);
        ink.beginPath();
        ink.moveTo(a.x, a.y);
        ink.lineTo(b.x, b.y);
        ink.stroke();
      }
    }
    ctx.drawImage(layer, 0, 0);
  }
  function commit(s: Snapshot) {
    history.current = [...history.current.slice(0, index.current + 1), s].slice(-60);
    index.current = history.current.length - 1;
    revision.current++;
    setVersion((v) => v + 1);
    render();
  }
  useEffect(() => {
    render();
  }, [version]);
  useEffect(() => {
    if (!active) {
      gesture.current = null;
      render();
    }
  }, [active]);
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
  function point(e: React.PointerEvent<HTMLCanvasElement>): Point {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1000, ((e.clientX - r.left) * 1000) / r.width)),
      y: Math.max(0, Math.min(1200, ((e.clientY - r.top) * 1200) / r.height)),
      p: e.pressure || 0.5,
    };
  }
  function finish(e: React.PointerEvent<HTMLCanvasElement>, cancel = false) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    if (!cancel) commit({ ...current(), strokes: [...current().strokes, g.stroke] });
    else render();
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
  }
  async function png() {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.current!.toBlob(resolve, 'image/png'),
    );
    if (!blob) throw new Error('The drawing could not be prepared.');
    return blob;
  }
  async function use(download = false) {
    try {
      const blob = await png();
      if (download) saveFile(blob, 'KotaLabs-drawing.png');
      else onUse(blob);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function photograph(file?: File) {
    if (!file) return;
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
      <div className="nb-canvas-tools">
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
      </div>
      <ErrorBox error={error} />
      <canvas
        ref={canvas}
        width={1000}
        height={1200}
        aria-label="Blank drawing canvas"
        onPointerDown={(e) => {
          if (gesture.current || busy || e.button !== 0) return;
          e.preventDefault();
          gesture.current = {
            id: e.pointerId,
            stroke: {
              points: [point(e)],
              color,
              size: tool === 'eraser' ? size * 4 : size,
              erase: tool === 'eraser',
            },
          };
          e.currentTarget.setPointerCapture(e.pointerId);
          render();
        }}
        onPointerMove={(e) => {
          const g = gesture.current;
          if (g?.id === e.pointerId && g.stroke.points.length < 5000) {
            g.stroke.points.push(point(e));
            render();
          }
        }}
        onPointerUp={(e) => finish(e)}
        onPointerCancel={(e) => finish(e, true)}
        onLostPointerCapture={(e) => {
          if (gesture.current) finish(e, true);
        }}
      />
      <p>
        Finger or stylus. Use this design to add the drawing to your order. Only selected designs
        are uploaded when you save the order.
      </p>
      <div className="nb-actions">
        <Button variant="secondary" loading={busy} onClick={() => upload.current?.click()}>
          <ImagePlus size={20} />
          Add design photo
        </Button>
        <Button variant="secondary" onClick={() => void use(true)}>
          <Download size={20} />
          Download image
        </Button>
        <Button onClick={() => void use()}>Use this design</Button>
      </div>
      <input
        hidden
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
