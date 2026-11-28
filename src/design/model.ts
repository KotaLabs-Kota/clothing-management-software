import { z } from 'zod';

export const STAGE = { width: 720, height: 820 };
export const garmentNames = ['Shirt', 'Kurta', 'Pant', 'Blazer', 'Suit', 'Blank canvas'] as const;
export const elementKinds = [
  'rect',
  'ellipse',
  'triangle',
  'line',
  'arrow',
  'pocket',
  'flap-pocket',
  'welt-pocket',
  'button',
  'buttons',
  'collar',
  'band-collar',
  'cuff',
  'seam',
  'text',
  'callout',
  'path',
] as const;
export type Garment = (typeof garmentNames)[number];
export type View = 'front' | 'back';
export type Pattern = 'solid' | 'pinstripe' | 'checks' | 'dots';
export type ElementKind = (typeof elementKinds)[number];
export type Point = { x: number; y: number; p: number };
export type DesignElement = {
  id: string;
  kind: ElementKind;
  label: string;
  view: View;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
  opacity: number;
  flipX: boolean;
  hidden: boolean;
  locked: boolean;
  text: string;
  points: Point[];
};
export type Design = {
  title: string;
  garment: Garment;
  fabric: { color: string; pattern: Pattern };
  regions: Record<string, string>;
  collar: 'point' | 'mandarin' | 'open';
  sleeves: 'long' | 'short';
  pocket: 'none' | 'patch' | 'flap' | 'welt';
  buttons: boolean;
  notes: string;
  elements: DesignElement[];
};
export type Selection =
  { type: 'element'; id: string } | { type: 'region'; id: string; label: string } | null;
export const fabrics = [
  { name: 'Oxford blue', color: '#b8d1e8' },
  { name: 'Midnight navy', color: '#243c59' },
  { name: 'Linen sand', color: '#d9c8a9' },
  { name: 'Sage green', color: '#adc5b7' },
  { name: 'Rose blush', color: '#dec0c0' },
  { name: 'Ivory', color: '#f2eee3' },
  { name: 'Charcoal', color: '#5b6472' },
  { name: 'Terracotta', color: '#b97e67' },
  { name: 'Lavender', color: '#c1b8d9' },
  { name: 'White', color: '#ffffff' },
  { name: 'Teal', color: '#397e85' },
  { name: 'Burgundy', color: '#82465a' },
];
export const elementLibrary: {
  kind: ElementKind;
  name: string;
  category: 'Details' | 'Shapes' | 'Notes';
  width: number;
  height: number;
  x?: number;
  y?: number;
}[] = [
  {
    kind: 'pocket',
    name: 'Patch pocket',
    category: 'Details',
    width: 75,
    height: 84,
    x: 388,
    y: 300,
  },
  {
    kind: 'flap-pocket',
    name: 'Flap pocket',
    category: 'Details',
    width: 82,
    height: 92,
    x: 385,
    y: 300,
  },
  {
    kind: 'welt-pocket',
    name: 'Welt pocket',
    category: 'Details',
    width: 90,
    height: 25,
    x: 385,
    y: 320,
  },
  {
    kind: 'collar',
    name: 'Point collar',
    category: 'Details',
    width: 130,
    height: 72,
    x: 295,
    y: 134,
  },
  {
    kind: 'band-collar',
    name: 'Mandarin collar',
    category: 'Details',
    width: 94,
    height: 36,
    x: 313,
    y: 137,
  },
  {
    kind: 'cuff',
    name: 'Rounded cuff',
    category: 'Details',
    width: 82,
    height: 43,
    x: 150,
    y: 403,
  },
  {
    kind: 'button',
    name: 'Single button',
    category: 'Details',
    width: 22,
    height: 22,
    x: 352,
    y: 325,
  },
  {
    kind: 'buttons',
    name: 'Button row',
    category: 'Details',
    width: 24,
    height: 235,
    x: 350,
    y: 250,
  },
  {
    kind: 'seam',
    name: 'Stitching line',
    category: 'Details',
    width: 130,
    height: 10,
    x: 285,
    y: 600,
  },
  { kind: 'rect', name: 'Rectangle', category: 'Shapes', width: 120, height: 90 },
  { kind: 'ellipse', name: 'Ellipse', category: 'Shapes', width: 110, height: 80 },
  { kind: 'triangle', name: 'Triangle', category: 'Shapes', width: 100, height: 90 },
  { kind: 'line', name: 'Line', category: 'Shapes', width: 130, height: 20 },
  { kind: 'arrow', name: 'Arrow', category: 'Shapes', width: 130, height: 45 },
  { kind: 'text', name: 'Text note', category: 'Notes', width: 190, height: 70, x: 460, y: 220 },
  {
    kind: 'callout',
    name: 'Instruction card',
    category: 'Notes',
    width: 180,
    height: 90,
    x: 35,
    y: 540,
  },
];
export function newDesign(garment: Garment = 'Shirt'): Design {
  return {
    title: 'The everyday Oxford',
    garment,
    fabric: { color: '#b8d1e8', pattern: 'solid' },
    regions: {},
    collar: 'point',
    sleeves: 'long',
    pocket: 'patch',
    buttons: true,
    notes: '',
    elements: [],
  };
}
export function makeElement(
  kind: ElementKind,
  view: View,
  color = '#25476a',
  count = 0,
): DesignElement {
  const spec = elementLibrary.find((e) => e.kind === kind);
  const detail = spec?.category === 'Details';
  return {
    id: crypto.randomUUID(),
    kind,
    view,
    label: spec?.name || 'Freehand sketch',
    x: spec?.x ?? 290 + (count % 4) * 14,
    y: spec?.y ?? 300 + (count % 4) * 14,
    width: spec?.width ?? 120,
    height: spec?.height ?? 90,
    rotation: 0,
    fill: detail ? '#edf2f7' : kind === 'callout' ? '#fff8e8' : 'none',
    stroke: color,
    strokeWidth: kind === 'seam' ? 2 : 2.5,
    opacity: 1,
    flipX: false,
    hidden: false,
    locked: false,
    text:
      kind === 'callout' ? 'Add stitching instructions' : kind === 'text' ? 'Your design note' : '',
    points: [],
  };
}
export function patchElement(doc: Design, id: string, patch: Partial<DesignElement>): Design {
  return { ...doc, elements: doc.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)) };
}
export function duplicateElement(doc: Design, id: string): { design: Design; id: string } | null {
  const original = doc.elements.find((e) => e.id === id);
  if (!original) return null;
  const copy = {
    ...original,
    id: crypto.randomUUID(),
    x: Math.min(STAGE.width - 24, original.x + 20),
    y: Math.min(STAGE.height - 24, original.y + 20),
    label: `${original.label.replace(/ copy$/, '').slice(0, 95)} copy`,
    locked: false,
  };
  return { design: { ...doc, elements: [...doc.elements, copy] }, id: copy.id };
}
export function reorderElement(doc: Design, id: string, direction: 'up' | 'down'): Design {
  const index = doc.elements.findIndex((e) => e.id === id);
  if (index < 0) return doc;
  const next = doc.elements.findIndex((e, i) =>
    direction === 'up' ? i > index && e.view === doc.elements[index].view : false,
  );
  const previous =
    doc.elements
      .map((e, i) => (e.view === doc.elements[index].view && i < index ? i : -1))
      .filter((i) => i >= 0)
      .at(-1) ?? -1;
  const target = direction === 'up' ? next : previous;
  if (target < 0) return doc;
  const elements = [...doc.elements];
  [elements[index], elements[target]] = [elements[target], elements[index]];
  return { ...doc, elements };
}
export function normalizeStroke(
  points: Point[],
  view: View,
  color: string,
  size: number,
): DesignElement | null {
  if (!points.length) return null;
  const minX = Math.min(...points.map((p) => p.x)),
    minY = Math.min(...points.map((p) => p.y));
  const width = Math.max(2, Math.max(...points.map((p) => p.x)) - minX),
    height = Math.max(2, Math.max(...points.map((p) => p.y)) - minY);
  return {
    ...makeElement('path', view, color),
    x: minX,
    y: minY,
    width,
    height,
    strokeWidth: size,
    points: points.map((p) => ({ x: (p.x - minX) / width, y: (p.y - minY) / height, p: p.p })),
  };
}
export function localPoint(point: { x: number; y: number }, element: DesignElement) {
  const angle = (-element.rotation * Math.PI) / 180,
    dx = point.x - (element.x + element.width / 2),
    dy = point.y - (element.y + element.height / 2);
  return {
    x: dx * Math.cos(angle) - dy * Math.sin(angle) + element.width / 2,
    y: dx * Math.sin(angle) + dy * Math.cos(angle) + element.height / 2,
  };
}
export function resizedElement(
  element: DesignElement,
  point: { x: number; y: number },
): DesignElement {
  // Keep the opposite (top-left) corner fixed even when the element is rotated.
  const a = (element.rotation * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  const anchor = {
    x: element.x + element.width / 2 - (c * element.width) / 2 + (s * element.height) / 2,
    y: element.y + element.height / 2 - (s * element.width) / 2 - (c * element.height) / 2,
  };
  const dx = point.x - anchor.x,
    dy = point.y - anchor.y;
  const width = clamp(dx * c + dy * s, 18, 680),
    height = clamp(-dx * s + dy * c, 12, 760);
  const center = {
    x: anchor.x + (c * width) / 2 - (s * height) / 2,
    y: anchor.y + (s * width) / 2 + (c * height) / 2,
  };
  return { ...element, x: center.x - width / 2, y: center.y - height / 2, width, height };
}
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
export const cleanColor = (value: string) => (/^#[0-9a-f]{6}$/i.test(value) ? value : '#25476a');
const color = z.string().regex(/^#[0-9a-f]{6}$/i),
  fill = z.union([color, z.literal('none')]);
const elementSchema = z
  .object({
    id: z.string().min(1).max(100),
    kind: z.enum(elementKinds),
    label: z.string().min(1).max(100),
    view: z.enum(['front', 'back']),
    x: z.number().min(-720).max(1440),
    y: z.number().min(-820).max(1640),
    width: z.number().positive().max(1200),
    height: z.number().positive().max(1000),
    rotation: z.number().min(-360).max(360),
    fill,
    stroke: color,
    strokeWidth: z.number().min(0.5).max(32),
    opacity: z.number().min(0.1).max(1),
    flipX: z.boolean(),
    hidden: z.boolean(),
    locked: z.boolean(),
    text: z.string().max(500),
    points: z
      .array(
        z
          .object({
            x: z.number().min(0).max(1),
            y: z.number().min(0).max(1),
            p: z.number().min(0).max(1),
          })
          .strict(),
      )
      .max(3000),
  })
  .strict();
const documentSchema = z
  .object({
    title: z.string().trim().min(1).max(80),
    garment: z.enum(garmentNames),
    fabric: z.object({ color, pattern: z.enum(['solid', 'pinstripe', 'checks', 'dots']) }).strict(),
    regions: z
      .record(z.string().regex(/^[a-zA-Z-]{1,40}$/), color)
      .refine((r) => Object.keys(r).length <= 20),
    collar: z.enum(['point', 'mandarin', 'open']),
    sleeves: z.enum(['long', 'short']),
    pocket: z.enum(['none', 'patch', 'flap', 'welt']),
    buttons: z.boolean(),
    notes: z.string().max(2000),
    elements: z.array(elementSchema).max(200),
  })
  .strict();
export function designFile(design: Design) {
  return {
    app: 'kotalabs-design',
    version: 1,
    design: {
      ...design,
      title: design.title.trim() || 'Untitled design',
      elements: design.elements.map((e) => ({ ...e, label: e.label.trim() || 'Design detail' })),
    },
  };
}
export function parseDesignFile(value: unknown): Design {
  const parsed = z
    .object({ app: z.literal('kotalabs-design'), version: z.literal(1), design: documentSchema })
    .strict()
    .safeParse(value);
  if (!parsed.success)
    throw new Error(
      'This is not a valid KotaLabs editable design. Only .json design files exported by the studio are supported.',
    );
  if (
    new Set(parsed.data.design.elements.map((e) => e.id)).size !==
    parsed.data.design.elements.length
  )
    throw new Error('Design contains duplicate element IDs.');
  return parsed.data.design;
}
export type DesignHistory = { past: Design[]; present: Design; future: Design[] };
export function historyStep(
  state: DesignHistory,
  action: { type: 'commit'; design: Design } | { type: 'undo' | 'redo' },
): DesignHistory {
  if (action.type === 'commit') {
    if (action.design === state.present) return state;
    return { past: [...state.past, state.present].slice(-60), present: action.design, future: [] };
  }
  if (action.type === 'undo' && state.past.length)
    return {
      past: state.past.slice(0, -1),
      present: state.past.at(-1)!,
      future: [state.present, ...state.future],
    };
  if (action.type === 'redo' && state.future.length)
    return {
      past: [...state.past, state.present].slice(-60),
      present: state.future[0],
      future: state.future.slice(1),
    };
  return state;
}
