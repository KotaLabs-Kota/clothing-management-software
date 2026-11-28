import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pencil,
  Eraser,
  Undo2,
  Redo2,
  Type,
  MoveUpRight,
  Minus,
  Trash2,
  Download,
  Send,
  Shirt,
  Maximize2,
  Hand,
  ChevronDown,
  ShieldCheck,
  MousePointer2,
  X,
} from 'lucide-react';
import { Button, Modal, Field } from '../components/ui';
import { ShareDialog, downloadBlob } from '../components/forms';
import { useStore } from '../store';
type Tool = 'pen' | 'eraser' | 'line' | 'arrow' | 'text';
type Point = { x: number; y: number; p: number };
type Stroke = { tool: Tool; color: string; size: number; points: Point[]; text?: string };
const W = 1100,
  H = 850;
function template(ctx: CanvasRenderingContext2D, kind: string) {
  if (kind === 'Blank canvas') return;
  ctx.save();
  ctx.translate(385, 90);
  ctx.strokeStyle = '#a7b5c7';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.fillStyle = '#fbfcfe';
  const path = (d: string, fill = true) => {
    const p = new Path2D(d);
    if (fill) ctx.fill(p);
    ctx.stroke(p);
  };
  if (kind === 'Pant') {
    path('M50 20 L280 20 L300 610 L190 610 L162 200 L139 610 L30 610 Z');
    path(
      'M50 50 L280 50 M162 50 L162 200 M69 50 Q80 130 40 160 M260 50 Q245 130 287 160 M35 580 L142 580 M190 580 L298 580',
      false,
    );
  } else {
    const long = kind === 'Kurta';
    path(
      `M90 30 L140 12 L190 30 L275 72 L330 225 L268 250 L230 150 L240 ${long ? 650 : 480} L40 ${long ? 650 : 480} L50 150 L12 250 L-50 225 L5 72 Z`,
    );
    if (kind === 'Shirt back') {
      path('M90 30 Q140 80 190 30 M32 112 L248 112', false);
    } else if (kind === 'Blazer' || kind === 'Suit') {
      path(
        'M90 30 L140 210 L190 30 M90 30 L72 100 L109 120 L90 140 L140 210 M190 30 L208 100 L171 120 L190 140 L140 210 L140 480 M68 270 L110 270 L110 290 L68 290 Z M170 270 L212 270 L212 290 L170 290 Z',
        false,
      );
      ctx.beginPath();
      ctx.arc(150, 260, 3, 0, Math.PI * 2);
      ctx.stroke();
      if (kind === 'Suit') {
        path('M65 490 L215 490 L225 690 L160 690 L140 540 L120 690 L55 690 Z');
      }
    } else {
      path(
        `M90 30 L140 85 L190 30 L170 104 L140 85 L110 104 Z M140 85 L140 ${long ? 340 : 480} M170 130 L211 130 L211 184 L190 197 L170 184 Z`,
        false,
      );
      for (let y = 130; y < (long ? 330 : 460); y += 50) {
        ctx.beginPath();
        ctx.arc(149, y, 2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    path(
      `M40 ${long ? 620 : 455} L240 ${long ? 620 : 455} M-43 205 L18 230 M263 230 L323 205`,
      false,
    );
  }
  ctx.restore();
}
function paintStroke(ctx: CanvasRenderingContext2D, s: Stroke) {
  if (!s.points.length) return;
  const first = s.points[0],
    last = s.points.at(-1)!;
  ctx.strokeStyle = s.tool === 'eraser' ? '#fff' : s.color;
  ctx.fillStyle = s.color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = s.size;
  if (s.tool === 'text') {
    ctx.font = `500 ${s.size * 3 + 15}px system-ui, sans-serif`;
    ctx.fillText(s.text || '', first.x, first.y);
    return;
  }
  if (s.tool === 'line' || s.tool === 'arrow') {
    ctx.beginPath();
    ctx.moveTo(first.x, first.y);
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
    if (s.tool === 'arrow') {
      const angle = Math.atan2(last.y - first.y, last.x - first.x),
        length = Math.max(16, s.size * 4);
      ctx.beginPath();
      ctx.moveTo(
        last.x - length * Math.cos(angle - Math.PI / 6),
        last.y - length * Math.sin(angle - Math.PI / 6),
      );
      ctx.lineTo(last.x, last.y);
      ctx.lineTo(
        last.x - length * Math.cos(angle + Math.PI / 6),
        last.y - length * Math.sin(angle + Math.PI / 6),
      );
      ctx.stroke();
    }
    return;
  }
  if (s.points.length === 1) {
    ctx.fillStyle = s.tool === 'eraser' ? '#fff' : s.color;
    ctx.beginPath();
    ctx.arc(first.x, first.y, s.size / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 1; i < s.points.length; i++) {
    const a = s.points[i - 1],
      b = s.points[i];
    ctx.lineWidth = s.size * (s.tool === 'pen' ? 0.4 + b.p * 0.9 : 1);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
}
export default function DesignStudio() {
  const { toast } = useStore();
  const canvas = useRef<HTMLCanvasElement>(null),
    container = useRef<HTMLDivElement>(null),
    active = useRef<Stroke | null>(null),
    pointer = useRef<number | null>(null);
  const [tool, setTool] = useState<Tool>('pen'),
    [color, setColor] = useState('#163252'),
    [size, setSize] = useState(3),
    [kind, setKind] = useState('Blank canvas'),
    [strokes, setStrokes] = useState<Stroke[]>([]),
    [redo, setRedo] = useState<Stroke[]>([]),
    [image, setImage] = useState<Blob>(),
    [annotation, setAnnotation] = useState(''),
    [showText, setShowText] = useState(false),
    [finger, setFinger] = useState(true),
    [full, setFull] = useState(false);
  const paint = useCallback(
    (target?: HTMLCanvasElement) => {
      const el = target || canvas.current;
      if (!el) return;
      const ctx = el.getContext('2d')!;
      ctx.setTransform(el.width / W, 0, 0, el.height / H, 0, 0);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, W, H);
      template(ctx, kind);
      strokes.forEach((s) => paintStroke(ctx, s));
      if (active.current) paintStroke(ctx, active.current);
    },
    [kind, strokes],
  );
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      if (!canvas.current || !container.current) return;
      const width = container.current.clientWidth;
      canvas.current.width = Math.round(width * Math.min(devicePixelRatio, 2));
      canvas.current.height = Math.round(((width * H) / W) * Math.min(devicePixelRatio, 2));
      paint();
    });
    if (container.current) observer.observe(container.current);
    return () => observer.disconnect();
  }, [paint]);
  useEffect(() => {
    paint();
  }, [paint]);
  const undo = useCallback(() => {
    if (strokes.length) {
      setRedo((r) => [...r, strokes.at(-1)!]);
      setStrokes((s) => s.slice(0, -1));
    }
  }, [strokes]);
  const redoStroke = useCallback(() => {
    if (redo.length) {
      setStrokes((s) => [...s, redo.at(-1)!]);
      setRedo((r) => r.slice(0, -1));
    }
  }, [redo]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'z' &&
        !(e.target instanceof HTMLInputElement)
      ) {
        e.preventDefault();
        e.shiftKey ? redoStroke() : undo();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [undo, redoStroke]);
  useEffect(() => {
    if (!strokes.length) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [strokes]);
  function point(e: React.PointerEvent): Point {
    const r = canvas.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) * W) / r.width,
      y: ((e.clientY - r.top) * H) / r.height,
      p: e.pressure || 0.5,
    };
  }
  function start(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0 || pointer.current !== null || (!finger && e.pointerType === 'touch'))
      return;
    e.preventDefault();
    if (tool === 'text') {
      if (!annotation.trim()) {
        setShowText(true);
        return;
      }
      setStrokes((s) => [...s, { tool, color, size, points: [point(e)], text: annotation }]);
      setRedo([]);
      return;
    }
    pointer.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    active.current = { tool, color, size: tool === 'eraser' ? size * 5 : size, points: [point(e)] };
    paint();
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (pointer.current !== e.pointerId || !active.current) return;
    const p = point(e);
    if (tool === 'line' || tool === 'arrow') active.current.points = [active.current.points[0], p];
    else active.current.points.push(p);
    paint();
  }
  function end(e: React.PointerEvent<HTMLCanvasElement>) {
    if (pointer.current !== e.pointerId) return;
    const stroke = active.current;
    active.current = null;
    pointer.current = null;
    if (stroke) {
      setStrokes((s) => [...s, stroke]);
      setRedo([]);
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
  }
  async function exportImage(share = false) {
    const el = document.createElement('canvas');
    el.width = W * 2;
    el.height = H * 2;
    paint(el);
    el.toBlob((blob) => {
      if (!blob) {
        toast('Could not export the drawing', 'error');
        return;
      }
      if (share) setImage(blob);
      else {
        downloadBlob(blob, 'KotaLabs-clothing-design.png');
        toast('Design exported as PNG');
      }
    }, 'image/png');
  }
  return (
    <div className={`page-enter studio ${full ? 'studio-full' : ''}`}>
      <div className="eyebrow">IDEAS, MADE TANGIBLE</div>
      <div className="page-heading">
        <div>
          <h1>
            The design studio<span className="blue-dot">.</span>
          </h1>
          <p>A blank canvas. A new possibility. Your craft, without the paper.</p>
        </div>
        <div className="heading-actions">
          <Button variant="secondary" onClick={() => void exportImage()}>
            <Download size={17} />
            Export PNG
          </Button>
          <Button onClick={() => void exportImage(true)}>
            <Send size={17} />
            Send to tailor
          </Button>
        </div>
      </div>
      <div className="studio-layout">
        <aside className="panel studio-side">
          <div className="studio-side-title">
            <Shirt size={18} />
            <h3>Start with a silhouette</h3>
          </div>
          <p>A helpful outline, or a fresh canvas.</p>
          <div className="template-grid">
            {['Blank canvas', 'Shirt front', 'Shirt back', 'Pant', 'Kurta', 'Blazer', 'Suit'].map(
              (t) => (
                <button
                  key={t}
                  className={kind === t ? 'selected' : ''}
                  onClick={() => {
                    if (
                      !strokes.length ||
                      confirm('Change the template? Your current drawing will stay on top.')
                    )
                      setKind(t);
                  }}
                >
                  <TemplateThumb kind={t} />
                  <span>{t}</span>
                </button>
              ),
            )}
          </div>
          <div className="studio-local">
            <ShieldCheck size={19} />
            <h4>Yours, and only yours.</h4>
            <p>
              Drawings stay in this session. Export or share before leaving. Nothing is uploaded to
              the cloud.
            </p>
          </div>
        </aside>
        <section className="studio-main">
          <div className="drawing-toolbar">
            <div className="tool-group">
              {[
                { id: 'pen', icon: Pencil, label: 'Freehand pen' },
                { id: 'eraser', icon: Eraser, label: 'Eraser' },
                { id: 'line', icon: Minus, label: 'Line' },
                { id: 'arrow', icon: MoveUpRight, label: 'Arrow' },
                { id: 'text', icon: Type, label: 'Text annotation' },
              ].map((t) => (
                <button
                  key={t.id}
                  aria-label={t.label}
                  title={t.label}
                  className={`tool-button ${tool === t.id ? 'active' : ''}`}
                  onClick={() => {
                    setTool(t.id as Tool);
                    if (t.id === 'text') setShowText(true);
                  }}
                >
                  <t.icon size={19} />
                </button>
              ))}
            </div>
            <div className="tool-group color-group">
              {['#163252', '#2f73ee', '#e75f5f', '#28a887', '#efb24b', '#905cce'].map((c) => (
                <button
                  aria-label={`Ink ${c}`}
                  title={c}
                  key={c}
                  onClick={() => {
                    setColor(c);
                    if (tool === 'eraser') setTool('pen');
                  }}
                  className={`color-swatch ${color === c ? 'selected' : ''}`}
                  style={{ background: c }}
                />
              ))}
              <input
                aria-label="Custom ink color"
                title="Custom ink color"
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
              />
            </div>
            <div className="brush-size">
              <span
                style={{
                  width: Math.min(size + 3, 16),
                  height: Math.min(size + 3, 16),
                  background: color,
                }}
              />
              <input
                aria-label="Brush size"
                type="range"
                min="1"
                max="16"
                value={size}
                onChange={(e) => setSize(+e.target.value)}
              />
              <small>{size}px</small>
            </div>
            <div className="tool-group history-tools">
              <button
                className="tool-button"
                aria-label="Undo"
                disabled={!strokes.length}
                onClick={undo}
              >
                <Undo2 size={19} />
              </button>
              <button
                className="tool-button"
                aria-label="Redo"
                disabled={!redo.length}
                onClick={redoStroke}
              >
                <Redo2 size={19} />
              </button>
            </div>
          </div>
          <div className="canvas-wrapper">
            <div className="canvas-topline">
              <span>
                <span className="mini-dot" />
                {kind === 'Blank canvas'
                  ? 'Your next great idea starts here'
                  : kind + ' · Draw your modifications'}
              </span>
              <div>
                <button
                  title={finger ? 'Disable finger drawing (stylus only)' : 'Enable finger drawing'}
                  aria-label="Toggle finger drawing"
                  className={`icon-btn ${finger ? 'active' : ''}`}
                  onClick={() => setFinger(!finger)}
                >
                  <Hand size={16} />
                </button>
                <button
                  aria-label={full ? 'Exit expanded canvas' : 'Expand canvas'}
                  className="icon-btn"
                  onClick={() => setFull(!full)}
                >
                  {full ? <X size={17} /> : <Maximize2 size={17} />}
                </button>
              </div>
            </div>
            <div ref={container} className="canvas-container">
              <canvas
                ref={canvas}
                aria-label="Garment drawing canvas. Use a stylus, finger, or mouse to draw."
                onPointerDown={start}
                onPointerMove={move}
                onPointerUp={end}
                onPointerCancel={end}
                style={{ cursor: tool === 'text' ? 'text' : 'crosshair' }}
              />
            </div>
            <div className="canvas-bottomline">
              <span>
                <Pencil size={13} />
                {tool === 'text'
                  ? `Click to place: ${annotation || 'set your annotation'}`
                  : 'Stylus & touch ready'}
                <span className="footer-dot" />
                {strokes.length} strokes
              </span>
              <button
                onClick={() => {
                  if (
                    confirm(
                      'Discard all drawing strokes? This clears undo history. Export first if you need a copy.',
                    )
                  ) {
                    setRedo([]);
                    setStrokes([]);
                  }
                }}
              >
                <Trash2 size={14} />
                Clear canvas
              </button>
            </div>
          </div>
          <div className="drawing-tip">
            <span>STUDIO TIP</span>Use arrows and text to mark collar changes, pocket placement, and
            stitching details.
          </div>
        </section>
      </div>
      {image && <ShareDialog image={image} onClose={() => setImage(undefined)} />}
      {showText && (
        <Modal
          title="Add a design note"
          subtitle="Write your note, then tap the canvas to place it."
          onClose={() => setShowText(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setTool('text');
              setShowText(false);
            }}
          >
            <div className="form-body">
              <Field label="Annotation">
                <input
                  autoFocus
                  required
                  maxLength={140}
                  value={annotation}
                  onChange={(e) => setAnnotation(e.target.value)}
                  placeholder="e.g. Add contrast stitching"
                />
              </Field>
              <Button type="submit" className="full">
                <Type size={17} />
                Place on canvas
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
function TemplateThumb({ kind }: { kind: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ctx = el.getContext('2d')!;
    ctx.clearRect(0, 0, 110, 78);
    ctx.save();
    ctx.scale(0.1, 0.09);
    if (kind === 'Blank canvas') {
      ctx.strokeStyle = '#a7b5c7';
      ctx.lineWidth = 10;
      ctx.setLineDash([30, 25]);
      ctx.strokeRect(375, 70, 350, 650);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(480, 395);
      ctx.lineTo(620, 395);
      ctx.moveTo(550, 325);
      ctx.lineTo(550, 465);
      ctx.stroke();
    } else template(ctx, kind);
    ctx.restore();
  }, [kind]);
  return <canvas width="110" height="78" ref={ref} aria-hidden="true" />;
}
