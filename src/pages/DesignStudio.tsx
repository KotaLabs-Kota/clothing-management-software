import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  MousePointer2,
  Pencil,
  Eraser,
  Type,
  MoveUpRight,
  Minus,
  Square,
  Circle,
  Triangle,
  PaintBucket,
  Undo2,
  Redo2,
  Download,
  Send,
  Shirt,
  Layers,
  Palette,
  Plus,
  Eye,
  EyeOff,
  LockKeyhole,
  UnlockKeyhole,
  Trash2,
  ChevronDown,
  ZoomIn,
  ZoomOut,
  Maximize2,
  X,
  Hand,
  ArrowLeft,
  ArrowRight,
  Check,
  ShieldCheck,
  Sparkles,
  SlidersHorizontal,
  Upload,
  Save,
  CheckCheck,
} from 'lucide-react';
import { Button, Modal, Field } from '../components/ui';
import { ShareDialog, downloadBlob } from '../components/forms';
import { useStore } from '../store';
import {
  DesignObject,
  DesignSheet,
  ElementThumb,
  GarmentArt,
  GarmentThumb,
} from '../design/artwork';
import Inspector, { FabricPanel } from '../design/Inspector';
import {
  STAGE,
  clamp,
  newDesign,
  makeElement,
  patchElement,
  duplicateElement,
  reorderElement,
  normalizeStroke,
  resizedElement,
  historyStep,
  designFile,
  parseDesignFile,
  elementLibrary,
  garmentNames,
  type Design,
  type DesignElement,
  type ElementKind,
  type Garment,
  type Selection,
  type Point,
  type View,
} from '../design/model';
import { packShopFile, readShopFile } from '../files';
import '../design/studio.css';

type Tool =
  | 'select'
  | 'pen'
  | 'eraser'
  | 'fill'
  | 'rect'
  | 'ellipse'
  | 'triangle'
  | 'line'
  | 'arrow'
  | 'text';
type Panel = 'Garment' | 'Elements' | 'Fabric' | 'Layers';
type Gesture = {
  pointerId: number;
  before: Design;
  start: Point;
  type: 'move' | 'resize' | 'rotate' | 'draw' | 'erase';
  element?: DesignElement;
  points: Point[];
  kind?: ElementKind;
  offset?: { x: number; y: number };
  ids?: Set<string>;
  angle?: number;
};
const toolList = [
  { id: 'select', label: 'Select & move', icon: MousePointer2 },
  { id: 'pen', label: 'Freehand pen', icon: Pencil },
  { id: 'eraser', label: 'Eraser', icon: Eraser },
  { id: 'fill', label: 'Fill section or shape', icon: PaintBucket },
  { id: 'rect', label: 'Draw rectangle', icon: Square },
  { id: 'ellipse', label: 'Draw ellipse', icon: Circle },
  { id: 'triangle', label: 'Draw triangle', icon: Triangle },
  { id: 'line', label: 'Draw line', icon: Minus },
  { id: 'arrow', label: 'Draw arrow', icon: MoveUpRight },
  { id: 'text', label: 'Text annotation', icon: Type },
] as const;
const toolHints: Record<Tool, string> = {
  select: 'Tap a detail to select it. Drag to move; use its handles to resize or rotate.',
  pen: 'Draw with your stylus or finger. Each stroke stays editable as its own layer.',
  eraser: 'Tap or drag over added elements to remove them. Your garment stays intact.',
  fill: 'Choose an ink colour, then tap a garment section or added shape to fill it.',
  rect: 'Drag on the design to draw a rectangle, or tap to add one.',
  ellipse: 'Drag on the design to draw an ellipse, or tap to add one.',
  triangle: 'Drag on the design to draw a triangle, or tap to add one.',
  line: 'Drag to draw a straight line.',
  arrow: 'Drag from the arrow’s start to the detail you want to highlight.',
  text: 'Write your annotation, then tap the design to place it.',
};
export default function DesignStudio({ active = true }: { active?: boolean }) {
  const { toast } = useStore();
  const [history, dispatch] = useReducer(historyStep, undefined, () => ({
    past: [],
    present: newDesign(),
    future: [],
  }));
  const [draft, setDraft] = useState<Design | null>(null),
    draftRef = useRef<Design | null>(null),
    gesture = useRef<Gesture | null>(null);
  const design = draft || history.present;
  const [selection, setSelection] = useState<Selection>(null),
    [view, setView] = useState<View>('front'),
    [panel, setPanel] = useState<Panel>('Garment'),
    [category, setCategory] = useState('All'),
    [tool, setTool] = useState<Tool>('select'),
    [color, setColor] = useState('#25476a'),
    [brush, setBrush] = useState(3),
    [zoom, setZoom] = useState(1),
    [grid, setGrid] = useState(false),
    [finger, setFinger] = useState(true),
    [expanded, setExpanded] = useState(false),
    [preview, setPreview] = useState(false),
    [previewView, setPreviewView] = useState<View | 'both'>('both'),
    [image, setImage] = useState<Blob>(),
    [exportMenu, setExportMenu] = useState(false),
    [exportView, setExportView] = useState<View | 'both'>('both'),
    [exporting, setExporting] = useState(false),
    [textDialog, setTextDialog] = useState(false),
    [annotation, setAnnotation] = useState(''),
    [inspectorOpen, setInspectorOpen] = useState(false),
    [fabricTarget, setFabricTarget] = useState('all'),
    [mobilePanel, setMobilePanel] = useState(true);
  const stageViewport = useRef<HTMLDivElement>(null);
  const [fitWidth, setFitWidth] = useState(650);
  const stage = useRef<SVGSVGElement>(null),
    upload = useRef<HTMLInputElement>(null),
    root = useRef<HTMLDivElement>(null);
  const selected =
    selection?.type === 'element' ? design.elements.find((e) => e.id === selection.id) : undefined;
  const visibleElements = design.elements.filter((e) => e.view === view);
  const busy = !!gesture.current;
  const commit = useCallback((next: Design) => dispatch({ type: 'commit', design: next }), []);
  function update(next: Partial<Design>) {
    commit({ ...history.present, ...next });
  }
  function clearSelection() {
    setSelection(null);
    setFabricTarget('all');
  }
  function changeView(next: View) {
    if (gesture.current) return;
    setView(next);
    clearSelection();
  }
  function undo() {
    if (gesture.current) return;
    dispatch({ type: 'undo' });
    clearSelection();
  }
  function redo() {
    if (gesture.current) return;
    dispatch({ type: 'redo' });
    clearSelection();
  }
  function patchSelected(patch: Partial<DesignElement>) {
    if (!selected) return;
    commit(patchElement(history.present, selected.id, patch));
  }
  function duplicate() {
    if (!selected) return;
    if (design.elements.length >= 200) {
      toast('This design has 200 elements. Remove unused layers first.', 'error');
      return;
    }
    const result = duplicateElement(history.present, selected.id);
    if (result) {
      commit(result.design);
      setSelection({ type: 'element', id: result.id });
      toast('Detail duplicated. Drag it into place.');
    }
  }
  function remove() {
    if (!selected || selected.locked) return;
    update({ elements: history.present.elements.filter((e) => e.id !== selected.id) });
    clearSelection();
  }
  function reorder(direction: 'up' | 'down') {
    if (selected && !selected.locked)
      commit(reorderElement(history.present, selected.id, direction));
  }
  function selectRegion(id: string, label: string) {
    setSelection({ type: 'region', id, label });
    setFabricTarget(id);
  }
  function setRegion(color: string | null) {
    if (selection?.type !== 'region') return;
    const regions = { ...history.present.regions };
    if (color) regions[selection.id] = color;
    else delete regions[selection.id];
    update({ regions });
  }
  function applyFabric(nextColor: string) {
    if (fabricTarget === 'all')
      update({ fabric: { ...design.fabric, color: nextColor }, regions: {} });
    else update({ regions: { ...design.regions, [fabricTarget]: nextColor } });
  }
  function addElement(kind: ElementKind) {
    if (design.elements.length >= 200) {
      toast('This design has 200 elements. Remove unused layers before adding more.', 'error');
      return;
    }
    const count = design.elements.filter((e) => e.view === view && e.kind === kind).length;
    const e = makeElement(kind, view, color, count);
    e.x += (count % 4) * 14;
    e.y += (count % 4) * 14;
    if (
      elementLibrary.find((x) => x.kind === kind)?.category === 'Details' &&
      !['buttons', 'button', 'seam'].includes(kind)
    )
      e.fill = design.fabric.color;
    const next = { ...history.present, elements: [...design.elements, e] };
    if (view === 'front' && ['pocket', 'flap-pocket', 'welt-pocket'].includes(kind))
      next.pocket = 'none';
    if (view === 'front' && ['collar', 'band-collar'].includes(kind)) next.collar = 'open';
    if (view === 'front' && kind === 'buttons') next.buttons = false;
    commit(next);
    setTool('select');
    setSelection({ type: 'element', id: e.id });
    toast(`${e.label} added. Drag it into place.`);
    if (window.innerWidth < 768) setMobilePanel(false);
  }
  useEffect(() => {
    if (!active || !stageViewport.current) return;
    const el = stageViewport.current;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth > 0 && el.clientHeight > 0)
        setFitWidth(
          Math.max(180, Math.min(650, el.clientWidth - 40, ((el.clientHeight - 43) * 720) / 820)),
        );
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [active]);
  function chooseGarment(garment: Garment) {
    if (garment === design.garment) return;
    if (
      design.elements.length &&
      !confirm(
        'Change the garment? Added details on both views will be cleared so they do not accidentally carry over. You can undo this change.',
      )
    )
      return;
    update({
      garment,
      regions: {},
      elements: [],
      pocket: ['Blazer', 'Suit'].includes(garment) ? 'welt' : 'patch',
    });
    clearSelection();
    setTool('select');
  }
  useEffect(() => {
    if (!active) return;
    function key(e: KeyboardEvent) {
      if (preview) {
        if (e.key === 'Escape') setPreview(false);
        return;
      }
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable) ||
        document.querySelector('[role="dialog"]')
      )
        return;
      if (gesture.current) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && selected) {
        e.preventDefault();
        duplicate();
        return;
      }
      if (e.key === 'Escape') {
        clearSelection();
        setTool('select');
        setExpanded(false);
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
        e.preventDefault();
        remove();
      }
      if (
        selected &&
        !selected.locked &&
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
      ) {
        e.preventDefault();
        const n = e.shiftKey ? 10 : 1;
        patchSelected({
          x: clamp(
            selected.x + (e.key === 'ArrowRight' ? n : e.key === 'ArrowLeft' ? -n : 0),
            -720,
            1440,
          ),
          y: clamp(
            selected.y + (e.key === 'ArrowDown' ? n : e.key === 'ArrowUp' ? -n : 0),
            -820,
            1640,
          ),
        });
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [active, preview, selected, history.present]);
  useEffect(() => {
    if (!history.past.length) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [history.past.length]);
  useEffect(() => {
    if (!active) {
      setExpanded(false);
      setExportMenu(false);
      gesture.current = null;
      draftRef.current = null;
      setDraft(null);
    }
  }, [active]);
  useEffect(() => {
    if (!exportMenu) return;
    const outside = (e: MouseEvent) => {
      if (!(e.target as Element).closest('.at-export-wrap')) setExportMenu(false);
    };
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, [exportMenu]);
  function point(e: React.PointerEvent<SVGSVGElement>): Point {
    const svg = stage.current!,
      matrix = svg.getScreenCTM();
    if (!matrix) return { x: 0, y: 0, p: 0.5 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    return { x: clamp(p.x, 0, STAGE.width), y: clamp(p.y, 0, STAGE.height), p: e.pressure || 0.5 };
  }
  function showDraft(next: Design) {
    draftRef.current = next;
    setDraft(next);
  }
  function hitElement(target: Element | null) {
    return target?.closest('[data-object]')?.getAttribute('data-object');
  }
  function fillAt(target: Element) {
    const id = hitElement(target),
      element = history.present.elements.find((e) => e.id === id);
    if (element) {
      if (element.locked) {
        toast('Unlock this detail before recolouring.', 'error');
        return;
      }
      const patch = ['path', 'text', 'line', 'arrow', 'seam'].includes(element.kind)
        ? { stroke: color }
        : { fill: color };
      commit(patchElement(history.present, element.id, patch));
      setSelection({ type: 'element', id: element.id });
      return;
    }
    const region = target.closest('[data-region]'),
      key = region?.getAttribute('data-region');
    if (key) {
      update({ regions: { ...design.regions, [key]: color } });
      selectRegion(key, region!.getAttribute('data-region-label') || 'Garment section');
    }
  }
  function start(e: React.PointerEvent<SVGSVGElement>) {
    if (
      e.button !== 0 ||
      gesture.current ||
      exporting ||
      (!finger && e.pointerType === 'touch' && ['pen', 'eraser'].includes(tool))
    )
      return;
    e.preventDefault();
    const p = point(e),
      target = e.target as Element;
    if (tool === 'fill') {
      fillAt(target);
      return;
    }
    if (tool === 'text') {
      if (!annotation.trim()) {
        setTextDialog(true);
        return;
      }
      if (design.elements.length >= 200) {
        toast('Remove some layers before adding more.', 'error');
        return;
      }
      const element = {
        ...makeElement('text', view, color),
        x: clamp(p.x, 0, STAGE.width - 180),
        y: clamp(p.y, 0, STAGE.height - 70),
        text: annotation.trim(),
      };
      update({ elements: [...design.elements, element] });
      setSelection({ type: 'element', id: element.id });
      setTool('select');
      return;
    }
    const id = hitElement(target),
      element = design.elements.find((x) => x.id === id);
    if (tool === 'select') {
      if (element) {
        setSelection({ type: 'element', id: element.id });
        if (element.locked) return;
        const handle = target.closest('[data-handle]')?.getAttribute('data-handle'),
          type = handle === 'resize' ? 'resize' : handle === 'rotate' ? 'rotate' : 'move';
        const angle =
          (Math.atan2(p.y - element.y - element.height / 2, p.x - element.x - element.width / 2) *
            180) /
          Math.PI;
        const a = (element.rotation * Math.PI) / 180,
          corner = {
            x:
              element.x +
              element.width / 2 +
              (Math.cos(a) * element.width) / 2 -
              (Math.sin(a) * element.height) / 2,
            y:
              element.y +
              element.height / 2 +
              (Math.sin(a) * element.width) / 2 +
              (Math.cos(a) * element.height) / 2,
          };
        gesture.current = {
          pointerId: e.pointerId,
          before: history.present,
          start: p,
          type,
          element,
          points: [],
          angle,
          offset: { x: p.x - corner.x, y: p.y - corner.y },
        };
      } else {
        const region = target.closest('[data-region]'),
          key = region?.getAttribute('data-region');
        if (key) selectRegion(key, region!.getAttribute('data-region-label') || 'Garment section');
        else clearSelection();
        return;
      }
    } else if (tool === 'eraser') {
      const ids = new Set<string>();
      if (element && !element.locked) ids.add(element.id);
      gesture.current = {
        pointerId: e.pointerId,
        before: history.present,
        start: p,
        type: 'erase',
        points: [],
        ids,
      };
      showDraft({
        ...history.present,
        elements: history.present.elements.filter((x) => !ids.has(x.id)),
      });
      clearSelection();
    } else {
      if (design.elements.length >= 200) {
        toast('This design has 200 elements. Remove unused layers first.', 'error');
        return;
      }
      const element = makeElement(tool === 'pen' ? 'path' : (tool as ElementKind), view, color);
      gesture.current = {
        pointerId: e.pointerId,
        before: history.present,
        start: p,
        type: 'draw',
        element,
        points: [p],
        kind: element.kind,
      };
      clearSelection();
      if (tool === 'pen') {
        const stroke = normalizeStroke([p], view, color, brush)!;
        showDraft({
          ...history.present,
          elements: [...history.present.elements, { ...stroke, id: element.id }],
        });
      }
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: React.PointerEvent<SVGSVGElement>) {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    const p = point(e);
    if (g.type === 'erase') {
      const id = hitElement(document.elementFromPoint(e.clientX, e.clientY)),
        element = g.before.elements.find((x) => x.id === id);
      if (element && !element.locked) g.ids!.add(element.id);
      showDraft({ ...g.before, elements: g.before.elements.filter((x) => !g.ids!.has(x.id)) });
      return;
    }
    const original = g.element!;
    let next: DesignElement;
    if (g.type === 'move')
      next = {
        ...original,
        x: clamp(original.x + p.x - g.start.x, -original.width + 20, STAGE.width - 20),
        y: clamp(original.y + p.y - g.start.y, -original.height + 20, STAGE.height - 20),
      };
    else if (g.type === 'resize')
      next = resizedElement(original, { x: p.x - g.offset!.x, y: p.y - g.offset!.y });
    else if (g.type === 'rotate') {
      const angle =
        (Math.atan2(p.y - original.y - original.height / 2, p.x - original.x - original.width / 2) *
          180) /
        Math.PI;
      const raw = original.rotation + angle - g.angle!;
      next = {
        ...original,
        rotation: Math.round(raw / (e.shiftKey ? 15 : 1)) * (e.shiftKey ? 15 : 1),
      };
      next.rotation = ((((next.rotation + 180) % 360) + 360) % 360) - 180;
    } else if (g.kind === 'path') {
      const last = g.points.at(-1)!;
      if (Math.hypot(p.x - last.x, p.y - last.y) < 1 || g.points.length >= 3000) return;
      g.points.push(p);
      next = { ...normalizeStroke(g.points, view, color, brush)!, id: original.id };
    } else {
      const dx = p.x - g.start.x,
        dy = p.y - g.start.y;
      if (g.kind === 'arrow' || g.kind === 'line') {
        const length = Math.max(18, Math.hypot(dx, dy)),
          height = g.kind === 'arrow' ? 34 : 12;
        next = {
          ...original,
          x: (p.x + g.start.x) / 2 - length / 2,
          y: (p.y + g.start.y) / 2 - height / 2,
          width: length,
          height,
          rotation: (Math.atan2(dy, dx) * 180) / Math.PI,
          strokeWidth: brush,
        };
      } else
        next = {
          ...original,
          x: Math.min(p.x, g.start.x),
          y: Math.min(p.y, g.start.y),
          width: Math.max(18, Math.abs(dx)),
          height: Math.max(12, Math.abs(dy)),
          fill: 'none',
          strokeWidth: brush,
        };
    }
    showDraft(
      g.type === 'draw'
        ? { ...g.before, elements: [...g.before.elements, next] }
        : patchElement(g.before, original.id, next),
    );
  }
  function end(e: React.PointerEvent<SVGSVGElement>, cancel = false) {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    let next = draftRef.current;
    if (!cancel && g.type === 'draw' && !next) {
      const element = { ...g.element!, x: g.start.x, y: g.start.y, strokeWidth: brush };
      next = { ...g.before, elements: [...g.before.elements, element] };
    }
    if (!cancel && next) {
      if (g.type !== 'erase' || g.ids?.size) commit(next);
      if (g.type === 'draw') setSelection({ type: 'element', id: g.element!.id });
    }
    gesture.current = null;
    draftRef.current = null;
    setDraft(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
    if (!cancel && g.type === 'draw' && g.kind !== 'path') setTool('select');
  }
  async function exportPNG(share = false) {
    if (exporting || gesture.current) return;
    setExporting(true);
    setExportMenu(false);
    try {
      const { designPNG } = await import('../design/export');
      const blob = await designPNG(history.present, exportView);
      if (share) setImage(blob);
      else {
        downloadBlob(blob, 'KotaLabs-clothing-design.png');
        toast('Design board exported as PNG');
      }
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setExporting(false);
    }
  }
  async function saveDesign() {
    try {
      downloadBlob(
        await packShopFile(designFile(history.present), 'design.data'),
        'KotaLabs-design.zip',
      );
      setExportMenu(false);
      toast('Design file prepared. Keep it safe and use Open saved design to continue later.');
    } catch {
      toast('The design could not be saved. Please try again.', 'error');
    }
  }
  async function importEditable(file: File) {
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('Choose a design file smaller than 5 MB.');
      const imported = parseDesignFile(await readShopFile(file, 'design.data', 5 * 1024 * 1024));
      if (
        history.past.length &&
        !confirm('Replace the current design with this file? You can undo the import.')
      )
        return;
      commit(imported);
      changeView('front');
      clearSelection();
      setTool('select');
      toast('Saved design opened. Nothing was uploaded.');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }
  function newProject() {
    if (
      !confirm(
        'Start a new design? Save the current design first if you need to keep it. You can undo this change.',
      )
    )
      return;
    commit(newDesign());
    setView('front');
    clearSelection();
    setTool('select');
    setPanel('Garment');
  }
  const inspector = (
    <Inspector
      design={design}
      view={view}
      selection={selection}
      onPatch={patchSelected}
      onRegion={setRegion}
      duplicate={duplicate}
      remove={remove}
      reorder={reorder}
    />
  );
  return (
    <div ref={root} className={`atelier ${expanded ? 'atelier-expanded' : ''}`}>
      <header className="atelier-header">
        <div>
          <div className="eyebrow">FROM AN IDEA TO “THAT’S THE ONE.”</div>
          <h1>
            The design studio<span className="blue-dot">.</span>
          </h1>
          <p>Build a look together. Make every detail feel personal.</p>
        </div>
        <div className="at-header-actions">
          <Button variant="secondary" onClick={() => setPreview(true)}>
            <Eye size={17} />
            Customer preview
          </Button>
          <div className="at-export-wrap">
            <Button
              variant="secondary"
              aria-expanded={exportMenu}
              onClick={() => setExportMenu(!exportMenu)}
              disabled={exporting}
            >
              <Download size={17} />
              Save / Open
              <ChevronDown size={13} />
            </Button>
            {exportMenu && (
              <div className="at-export-menu">
                <span>TAKE YOUR DESIGN WITH YOU</span>
                <label>
                  PNG includes
                  <select
                    aria-label="PNG export views"
                    value={exportView}
                    onChange={(e) => setExportView(e.target.value as View | 'both')}
                  >
                    <option value="both">Front & back</option>
                    <option value="front">Front only</option>
                    <option value="back">Back only</option>
                  </select>
                </label>
                <button onClick={() => void exportPNG()}>
                  <Download size={16} />
                  <div>
                    <b>Export PNG</b>
                    <small>Presentation-ready image</small>
                  </div>
                </button>
                <button onClick={() => void saveDesign()}>
                  <Save size={16} />
                  <div>
                    <b>Save design</b>
                    <small>Keep a copy to continue later</small>
                  </div>
                </button>
                <button
                  onClick={() => {
                    upload.current?.click();
                    setExportMenu(false);
                  }}
                >
                  <Upload size={16} />
                  <div>
                    <b>Open saved design</b>
                    <small>Local files only · up to 5 MB</small>
                  </div>
                </button>
              </div>
            )}
          </div>
          <Button loading={exporting} onClick={() => void exportPNG(true)}>
            <Send size={17} />
            Send to tailor
          </Button>
        </div>
      </header>
      <div className="at-project-bar">
        <div className="at-project-name">
          <span className="at-project-icon">
            <Shirt size={19} />
          </span>
          <div>
            <input
              aria-label="Design title"
              maxLength={80}
              value={design.title}
              placeholder="Name your design"
              onChange={(e) => update({ title: e.target.value })}
            />
            <span>
              <i />
              {history.past.length ? 'Edited in this session' : 'Ready to make your own'}
              <b>·</b>Not saved to cloud
            </span>
          </div>
        </div>
        <div className="at-project-flow">
          <span className="current">
            <b>1</b>Build the look
          </span>
          <i />
          <span>
            <b>2</b>Make it personal
          </span>
          <i />
          <button onClick={() => setPreview(true)}>
            <b>3</b>Show & share
            <ArrowRight size={13} />
          </button>
        </div>
        <button
          className="at-icon-button at-expand-top"
          aria-label={expanded ? 'Exit expanded workspace' : 'Expand design workspace'}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <X size={16} /> : <Maximize2 size={16} />}
        </button>
        <button className="at-subtle-button" onClick={newProject}>
          <Plus size={15} />
          New design
        </button>
      </div>
      <div className="at-workspace">
        <aside className={`at-library ${mobilePanel ? 'at-mobile-open' : ''}`}>
          <div className="at-library-tabs">
            {(
              [
                { name: 'Garment', icon: Shirt },
                { name: 'Elements', icon: Plus },
                { name: 'Fabric', icon: Palette },
                { name: 'Layers', icon: Layers },
              ] as const
            ).map((t) => (
              <button
                key={t.name}
                className={panel === t.name ? 'active' : ''}
                aria-pressed={panel === t.name}
                onClick={() => {
                  if (panel === t.name && window.innerWidth < 768) setMobilePanel(!mobilePanel);
                  else setMobilePanel(true);
                  setPanel(t.name);
                }}
              >
                <t.icon size={18} />
                <span>{t.name}</span>
              </button>
            ))}
          </div>
          <div className="at-library-content">
            {panel === 'Garment' && (
              <>
                <div className="at-panel-caption">
                  <span>START WITH A SILHOUETTE</span>
                  <h3>What are we making?</h3>
                  <p>A head start, not a blank page.</p>
                </div>
                <div className="at-garment-grid">
                  {garmentNames.map((g) => (
                    <button
                      key={g}
                      className={design.garment === g ? 'chosen' : ''}
                      aria-label={g === 'Shirt' ? 'Shirt front' : g}
                      aria-pressed={design.garment === g}
                      onClick={() => chooseGarment(g)}
                    >
                      {g === 'Blank canvas' ? (
                        <span className="at-blank-thumbnail">
                          <Plus size={23} />
                        </span>
                      ) : (
                        <GarmentThumb garment={g} />
                      )}
                      <span>
                        {g === 'Pant' ? 'Trousers' : g === 'Blank canvas' ? 'Blank canvas' : g}
                      </span>
                      {design.garment === g && (
                        <i>
                          <Check size={10} />
                        </i>
                      )}
                    </button>
                  ))}
                </div>
                {!['Pant', 'Blank canvas'].includes(design.garment) && (
                  <>
                    <div className="at-divider" />
                    <div className="at-config">
                      <Field label="Collar style">
                        <select
                          aria-label="Garment collar style"
                          value={design.collar}
                          onChange={(e) => update({ collar: e.target.value as Design['collar'] })}
                        >
                          <option value="point">Classic point</option>
                          <option value="mandarin">Mandarin / band</option>
                          <option value="open">Open / no collar</option>
                        </select>
                      </Field>
                      <Field label="Sleeve length">
                        <select
                          aria-label="Garment sleeve length"
                          value={design.sleeves}
                          onChange={(e) => update({ sleeves: e.target.value as Design['sleeves'] })}
                        >
                          <option value="long">Full sleeve</option>
                          <option value="short">Short sleeve</option>
                        </select>
                      </Field>
                      <Field label="Chest pocket">
                        <select
                          aria-label="Garment chest pocket"
                          value={design.pocket}
                          onChange={(e) => update({ pocket: e.target.value as Design['pocket'] })}
                        >
                          <option value="patch">Patch pocket</option>
                          <option value="flap">Flap pocket</option>
                          <option value="welt">Welt pocket</option>
                          <option value="none">No pocket</option>
                        </select>
                      </Field>
                      <label className="at-checkbox-label">
                        <input
                          type="checkbox"
                          checked={design.buttons}
                          onChange={(e) => update({ buttons: e.target.checked })}
                        />
                        Show front buttons
                      </label>
                    </div>
                  </>
                )}
                <div className="at-library-tip">
                  <Sparkles size={17} />
                  <p>Try a contrast collar or a patch pocket. Small details make it theirs.</p>
                </div>
              </>
            )}
            {panel === 'Elements' && (
              <>
                <div className="at-panel-caption">
                  <span>THE DETAILS MAKE THE DESIGN</span>
                  <h3>Add a little character.</h3>
                  <p>Tap to add, then drag into place.</p>
                </div>
                <div className="at-element-categories">
                  {['All', 'Details', 'Shapes', 'Notes'].map((c) => (
                    <button
                      key={c}
                      className={category === c ? 'active' : ''}
                      onClick={() => setCategory(c)}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <div className="at-elements-grid">
                  {elementLibrary
                    .filter((e) => category === 'All' || e.category === category)
                    .map((item) => (
                      <button
                        key={item.kind}
                        aria-label={`Add ${item.name.toLowerCase()}`}
                        onClick={() => addElement(item.kind)}
                      >
                        <ElementThumb kind={item.kind} />
                        <span>{item.name}</span>
                        <i>
                          <Plus size={10} />
                        </i>
                      </button>
                    ))}
                </div>
                <p className="at-muted-note">
                  Added details are fully editable. Adding a custom pocket, collar or button row
                  replaces its built-in front detail.
                </p>
              </>
            )}
            {panel === 'Fabric' && (
              <FabricPanel
                design={design}
                view={view}
                target={fabricTarget}
                setTarget={setFabricTarget}
                onColor={applyFabric}
                onPattern={(pattern) => update({ fabric: { ...design.fabric, pattern } })}
              />
            )}
            {panel === 'Layers' && (
              <>
                <div className="at-panel-caption">
                  <span>EVERY DETAIL, IN ORDER</span>
                  <h3>Your design layers.</h3>
                  <p>{view === 'front' ? 'Front' : 'Back'} view · topmost shown first</p>
                </div>
                <div className="at-layers">
                  {[...visibleElements].reverse().map((e) => (
                    <div
                      key={e.id}
                      className={
                        selection?.type === 'element' && selection.id === e.id ? 'chosen' : ''
                      }
                    >
                      <button
                        className="at-layer-select"
                        onClick={() => {
                          setSelection({ type: 'element', id: e.id });
                          setTool('select');
                        }}
                      >
                        <span>
                          <ElementThumb kind={e.kind} />
                        </span>
                        <b>{e.label}</b>
                      </button>
                      <button
                        className="at-icon-button"
                        aria-label={`${e.hidden ? 'Show' : 'Hide'} ${e.label}`}
                        onClick={() => commit(patchElement(design, e.id, { hidden: !e.hidden }))}
                      >
                        {e.hidden ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                      <button
                        className="at-icon-button"
                        aria-label={`${e.locked ? 'Unlock' : 'Lock'} ${e.label}`}
                        onClick={() => commit(patchElement(design, e.id, { locked: !e.locked }))}
                      >
                        {e.locked ? <LockKeyhole size={14} /> : <UnlockKeyhole size={14} />}
                      </button>
                    </div>
                  ))}
                  {!visibleElements.length && (
                    <div className="at-empty-layers">
                      <Layers size={30} />
                      <h4>A little room for detail.</h4>
                      <p>Add a pocket, shape, note or a freehand sketch. Each one appears here.</p>
                      <button onClick={() => setPanel('Elements')}>
                        Explore elements
                        <ArrowRight size={13} />
                      </button>
                    </div>
                  )}
                  <div className="at-garment-layer">
                    <LockKeyhole size={14} />
                    <span>{design.garment} · base garment</span>
                    <span>BASE</span>
                  </div>
                </div>
              </>
            )}
          </div>
          <div className="at-library-privacy">
            <ShieldCheck size={15} />
            <span>Designed here. Never uploaded.</span>
          </div>
        </aside>
        <section className="at-editor">
          <div className="at-toolbar">
            <div className="at-tools" role="toolbar" aria-label="Design tools">
              {toolList.map((t) => (
                <button
                  key={t.id}
                  aria-label={t.label}
                  title={t.label}
                  aria-pressed={tool === t.id}
                  className={tool === t.id ? 'active' : ''}
                  onClick={() => {
                    setTool(t.id);
                    if (t.id === 'text') setTextDialog(true);
                  }}
                >
                  <t.icon size={18} />
                </button>
              ))}
            </div>
            <div className="at-toolbar-actions">
              <button
                aria-label="Undo"
                title="Undo (Ctrl+Z)"
                disabled={!history.past.length || busy}
                onClick={undo}
              >
                <Undo2 size={18} />
              </button>
              <button
                aria-label="Redo"
                title="Redo (Ctrl+Shift+Z)"
                disabled={!history.future.length || busy}
                onClick={redo}
              >
                <Redo2 size={18} />
              </button>
            </div>
          </div>
          <div className="at-tool-settings">
            <label className="at-ink-picker">
              <input
                type="color"
                aria-label="Drawing and fill colour"
                value={color}
                onChange={(e) => setColor(e.target.value)}
              />
              <span>{tool === 'fill' ? 'Fill colour' : 'Ink colour'}</span>
            </label>
            <label className="at-brush-control">
              <span>Weight</span>
              <input
                type="range"
                aria-label="Brush size"
                min="1"
                max="16"
                value={brush}
                onChange={(e) => setBrush(+e.target.value)}
              />
              <small>{brush}px</small>
            </label>
            <div className="at-view-toggle" aria-label="Garment view">
              <button
                aria-pressed={view === 'front'}
                className={view === 'front' ? 'active' : ''}
                onClick={() => changeView('front')}
              >
                Front
              </button>
              <button
                aria-pressed={view === 'back'}
                className={view === 'back' ? 'active' : ''}
                onClick={() => changeView('back')}
              >
                Back
              </button>
            </div>
          </div>
          <div className={`at-artboard ${grid ? 'at-grid-on' : ''}`}>
            <div className="at-artboard-label">
              <span>
                {design.garment.toUpperCase()}
                <i />
                {view.toUpperCase()} VIEW
              </span>
              <span>2D STYLE PREVIEW</span>
            </div>
            <div ref={stageViewport} className="at-stage-scroll">
              <div
                className="at-page"
                style={{ width: `${zoom * 100}%`, maxWidth: fitWidth * zoom }}
              >
                <svg
                  ref={stage}
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox={`0 0 ${STAGE.width} ${STAGE.height}`}
                  role="img"
                  aria-label="Garment drawing canvas. Use a stylus, finger, or mouse to design."
                  className={`at-canvas at-canvas-${tool}`}
                  onPointerDown={start}
                  onPointerMove={move}
                  onPointerUp={(e) => end(e)}
                  onPointerCancel={(e) => end(e, true)}
                  onLostPointerCapture={(e) => {
                    if (gesture.current) end(e, true);
                  }}
                >
                  <GarmentArt design={design} view={view} selection={selection} />
                  {visibleElements.map((e) => (
                    <DesignObject
                      key={e.id}
                      element={e}
                      interactive
                      selected={selection?.type === 'element' && selection.id === e.id}
                    />
                  ))}
                </svg>
                <div className="at-paper-mark">
                  <span>KOTALABS / DESIGN STUDIO</span>
                  <span>
                    {view === 'front' ? '01' : '02'} — {view.toUpperCase()}
                  </span>
                </div>
              </div>
            </div>
            <div className="at-canvas-controls">
              <div>
                <button
                  aria-label="Zoom out"
                  disabled={zoom <= 0.6}
                  onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.1) * 10) / 10))}
                >
                  <ZoomOut size={16} />
                </button>
                <button
                  className="at-zoom-value"
                  aria-label="Fit design to screen"
                  onClick={() => setZoom(1)}
                >
                  {Math.round(zoom * 100)}%<ChevronDown size={11} />
                </button>
                <button
                  aria-label="Zoom in"
                  disabled={zoom >= 2}
                  onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.1) * 10) / 10))}
                >
                  <ZoomIn size={16} />
                </button>
              </div>
              <div>
                <button
                  className={grid ? 'active' : ''}
                  aria-label="Toggle alignment grid"
                  aria-pressed={grid}
                  onClick={() => setGrid(!grid)}
                >
                  <span className="at-grid-icon" />
                </button>
                <button
                  aria-label="Toggle finger drawing"
                  aria-pressed={finger}
                  title={finger ? 'Finger & stylus enabled' : 'Stylus-only drawing'}
                  className={finger ? 'active' : ''}
                  onClick={() => setFinger(!finger)}
                >
                  <Hand size={16} />
                </button>
                <button
                  aria-label={expanded ? 'Exit expanded canvas' : 'Expand canvas'}
                  onClick={() => setExpanded(!expanded)}
                >
                  {expanded ? <X size={16} /> : <Maximize2 size={16} />}
                </button>
              </div>
            </div>
          </div>
          <div className="at-editor-status">
            <span>
              <i />
              {toolHints[tool]}
            </span>
            <button
              aria-label="Edit selected detail"
              className="at-open-properties"
              onClick={() => setInspectorOpen(true)}
            >
              <SlidersHorizontal size={14} />
              {selection ? 'Edit selection' : 'Properties'}
            </button>
          </div>
          <div className="at-bottom-actions">
            <span>
              <Layers size={14} />
              {visibleElements.length} {visibleElements.length === 1 ? 'element' : 'elements'}
              {design.elements.filter((e) => e.kind === 'path' && e.view === view).length > 0 && (
                <small>
                  {' '}
                  · {
                    design.elements.filter((e) => e.kind === 'path' && e.view === view).length
                  }{' '}
                  strokes
                </small>
              )}
            </span>
            <button
              disabled={!visibleElements.length}
              onClick={() => {
                if (
                  confirm(
                    `Clear all added elements on the ${view} view? The garment and fabric stay. You can undo this.`,
                  )
                ) {
                  update({ elements: design.elements.filter((e) => e.view !== view) });
                  clearSelection();
                }
              }}
            >
              <Trash2 size={13} />
              Clear additions
            </button>
          </div>
        </section>
        <aside className="at-properties">
          <div className="at-properties-title">
            <h3>Design details</h3>
            <SlidersHorizontal size={16} />
          </div>
          <div className="at-properties-content">
            {inspector}
            <div className="at-divider" />
            <Field label="Tailoring instructions">
              <textarea
                aria-label="Tailoring instructions"
                maxLength={2000}
                rows={4}
                placeholder="e.g. Contrast collar, regular fit, matching buttons…"
                value={design.notes}
                onChange={(e) => update({ notes: e.target.value })}
              />
            </Field>
            <div className="at-private-note">
              <ShieldCheck size={14} />
              <span>In-session only. Save your design before closing to continue later.</span>
            </div>
          </div>
        </aside>
      </div>
      <footer className="at-footer">
        <span>
          <ShieldCheck size={13} />
          Your ideas stay on this device. No cloud uploads, no paid design service.
        </span>
        <span>A style reference, not a scaled cutting pattern.</span>
      </footer>
      <input
        type="file"
        ref={upload}
        className="sr-only"
        accept=".zip,.json,application/zip,application/json"
        aria-label="Open saved design file"
        onChange={(e) => {
          if (e.target.files?.[0]) void importEditable(e.target.files[0]);
          e.target.value = '';
        }}
      />
      {image && (
        <ShareDialog
          image={image}
          designInstructions={`Design: ${design.title || 'Untitled design'}\nGarment: ${design.garment}\nFabric: ${design.fabric.color} · ${design.fabric.pattern}\n${design.notes}`}
          onClose={() => setImage(undefined)}
        />
      )}
      {inspectorOpen && (
        <Modal
          title="Edit design details"
          subtitle="Changes update your design immediately."
          onClose={() => setInspectorOpen(false)}
        >
          <div className="at-mobile-inspector">
            {inspector}
            <div className="at-divider" />
            <Field label="Tailoring instructions">
              <textarea
                aria-label="Mobile tailoring instructions"
                rows={4}
                maxLength={2000}
                value={design.notes}
                onChange={(e) => update({ notes: e.target.value })}
              />
            </Field>
            <Button onClick={() => setInspectorOpen(false)}>
              <Check size={16} />
              Done
            </Button>
          </div>
        </Modal>
      )}
      {textDialog && (
        <Modal
          title="Add a design note"
          subtitle="Write your note, then tap the design to place it. Edit it later in Design details."
          onClose={() => setTextDialog(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setTextDialog(false);
              setTool('text');
            }}
          >
            <div className="form-body">
              <Field label="Annotation">
                <textarea
                  aria-label="Annotation"
                  autoFocus
                  required
                  maxLength={500}
                  rows={3}
                  value={annotation}
                  onChange={(e) => setAnnotation(e.target.value)}
                  placeholder="e.g. Add contrast stitching around the collar"
                />
              </Field>
              <Button type="submit">
                <Type size={16} />
                Place on canvas
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {preview && (
        <div className="at-presentation">
          <header>
            <button onClick={() => setPreview(false)}>
              <ArrowLeft size={18} />
              Back to studio
            </button>
            <div>
              <span>KOTALABS</span>
              <b>A little closer to the perfect fit.</b>
            </div>
            <div>
              <label>
                Show
                <select
                  aria-label="Customer preview views"
                  value={previewView}
                  onChange={(e) => setPreviewView(e.target.value as View | 'both')}
                >
                  <option value="both">Front & back</option>
                  <option value="front">Front only</option>
                  <option value="back">Back only</option>
                </select>
              </label>
              <Button
                onClick={() => {
                  setPreview(false);
                  setExportView(previewView);
                  setExportMenu(true);
                }}
              >
                <Download size={16} />
                Export design
              </Button>
            </div>
          </header>
          <main>
            <div
              className={`at-presentation-sheet ${previewView === 'both' ? 'at-sheet-both' : ''}`}
            >
              <DesignSheet design={design} view={previewView} />
            </div>
          </main>
          <footer>
            <span>
              <CheckCheck size={15} />
              Designed together. Made just for you.
            </span>
            <span>Fabric colours may vary on screen. Confirm with a physical swatch.</span>
          </footer>
        </div>
      )}
    </div>
  );
}
