import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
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
  type DesignHistory,
} from './model';
import { DesignSheet, garmentParts, sheetLayout } from './artwork';

describe('garment designer model', () => {
  it('starts with a coloured garment rather than an empty drawing surface', () => {
    const d = newDesign();
    expect(d.garment).toBe('Shirt');
    expect(d.fabric.color).toBe('#b8d1e8');
    expect(garmentParts(d, 'front').map((p) => p.id)).toContain('collar');
    expect(garmentParts(d, 'back').map((p) => p.id)).toContain('yoke');
  });
  it('keeps front/back elements independent', () => {
    const d = newDesign(),
      front = makeElement('pocket', 'front'),
      back = makeElement('seam', 'back');
    d.elements = [front, back];
    const revised = patchElement(d, front.id, { fill: '#abcdef' });
    expect(revised.elements[0].fill).toBe('#abcdef');
    expect(revised.elements[1]).toBe(back);
    expect(d.elements[0].fill).not.toBe('#abcdef');
  });
  it('duplicates without aliasing the original and gives the copy a unique ID', () => {
    const d = newDesign();
    d.elements = [makeElement('pocket', 'front')];
    const copy = duplicateElement(d, d.elements[0].id)!;
    expect(copy.id).not.toBe(d.elements[0].id);
    expect(copy.design.elements).toHaveLength(2);
    expect(copy.design.elements[1].x).toBe(d.elements[0].x + 20);
    expect(d.elements).toHaveLength(1);
  });
  it('reorders within the same view, without crossing the opposite view', () => {
    const d = newDesign();
    const a = makeElement('pocket', 'front'),
      b = makeElement('text', 'back'),
      c = makeElement('ellipse', 'front');
    d.elements = [a, b, c];
    const reordered = reorderElement(d, a.id, 'up');
    expect(reordered.elements.map((e) => e.id)).toEqual([c.id, b.id, a.id]);
    expect(reorderElement(reordered, a.id, 'down').elements.map((e) => e.id)).toEqual([
      a.id,
      b.id,
      c.id,
    ]);
  });
  it('normalizes freehand points without dropping stylus pressure', () => {
    const stroke = normalizeStroke(
      [
        { x: 10, y: 20, p: 0.2 },
        { x: 70, y: 80, p: 0.9 },
      ],
      'back',
      '#aabbcc',
      4,
    )!;
    expect(stroke).toMatchObject({
      x: 10,
      y: 20,
      width: 60,
      height: 60,
      view: 'back',
      strokeWidth: 4,
    });
    expect(stroke.points).toEqual([
      { x: 0, y: 0, p: 0.2 },
      { x: 1, y: 1, p: 0.9 },
    ]);
    expect(normalizeStroke([], 'front', '#ffffff', 3)).toBeNull();
  });
  it('supports a single stylus tap as a visible dot', () => {
    const stroke = normalizeStroke([{ x: 50, y: 80, p: 0.4 }], 'front', '#ffffff', 3)!;
    expect(stroke.width).toBeGreaterThan(0);
    expect(stroke.height).toBeGreaterThan(0);
    expect(
      parseDesignFile(designFile({ ...newDesign(), elements: [stroke] })).elements,
    ).toHaveLength(1);
  });
  it('resizes rotated details with their opposite corner fixed', () => {
    const e = {
      ...makeElement('rect', 'front'),
      x: 100,
      y: 200,
      width: 100,
      height: 80,
      rotation: 90,
    };
    const before = { x: e.x + e.width / 2 + e.height / 2, y: e.y + e.height / 2 - e.width / 2 };
    const r = resizedElement(e, { x: before.x - 120, y: before.y + 160 });
    const after = { x: r.x + r.width / 2 + r.height / 2, y: r.y + r.height / 2 - r.width / 2 };
    expect(r.width).toBeCloseTo(160);
    expect(r.height).toBeCloseTo(120);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });
  it('undoes and redoes complete actions including fabric, geometry, notes and deletion', () => {
    const initial = newDesign();
    let h: DesignHistory = { past: [], present: initial, future: [] };
    const modified = {
      ...initial,
      fabric: { ...initial.fabric, color: '#abcdef' },
      notes: 'Contrast collar',
      elements: [makeElement('pocket', 'front')],
    };
    h = historyStep(h, { type: 'commit', design: modified });
    h = historyStep(h, { type: 'undo' });
    expect(h.present).toBe(initial);
    h = historyStep(h, { type: 'redo' });
    expect(h.present).toBe(modified);
    h = historyStep(h, { type: 'commit', design: { ...modified, elements: [] } });
    expect(h.present.elements).toEqual([]);
    expect(historyStep(h, { type: 'undo' }).present.elements).toHaveLength(1);
  });
  it('bounds history and clears the redo branch after a new edit', () => {
    let h: DesignHistory = { past: [], present: newDesign(), future: [] };
    for (let i = 0; i < 75; i++)
      h = historyStep(h, { type: 'commit', design: { ...h.present, title: `Design ${i}` } });
    expect(h.past).toHaveLength(60);
    h = historyStep(h, { type: 'undo' });
    h = historyStep(h, { type: 'commit', design: { ...h.present, notes: 'New branch' } });
    expect(h.future).toEqual([]);
  });
});
describe('local editable designs and safe presentation exports', () => {
  it('round-trips a complete design with patterns, coloured regions and layers', () => {
    const d = {
      ...newDesign(),
      regions: { collar: '#ffffff' },
      fabric: { color: '#abcdef', pattern: 'checks' as const },
      elements: [makeElement('flap-pocket', 'back')],
    };
    expect(parseDesignFile(JSON.parse(JSON.stringify(designFile(d))))).toEqual(d);
  });
  it('normalizes empty user-facing names into importable exports', () => {
    const d = {
      ...newDesign(),
      title: ' ',
      elements: [{ ...makeElement('text', 'front'), label: '' }],
    };
    const result = parseDesignFile(designFile(d));
    expect(result.title).toBe('Untitled design');
    expect(result.elements[0].label).toBe('Design detail');
  });
  it('rejects unknown markup/images, invalid colours, oversized coordinates and duplicate IDs', () => {
    const d = newDesign();
    for (const change of [
      { fabric: { color: 'url(https://example.com/image)', pattern: 'solid' } },
      { elements: [{ ...makeElement('rect', 'front'), x: 999999 }] },
      { remoteImage: 'https://example.com/image' },
    ])
      expect(() => parseDesignFile(designFile({ ...d, ...change } as typeof d))).toThrow();
    const e = makeElement('pocket', 'front');
    expect(() => parseDesignFile(designFile({ ...d, elements: [e, e] }))).toThrow(/duplicate/);
  });
  it('renders all notes and escapes markup in standalone SVG output', () => {
    const d = {
      ...newDesign(),
      title: '<script>not markup</script>',
      notes: 'Make a contrast collar. '.repeat(75) + 'FINAL INSTRUCTION',
      elements: [{ ...makeElement('callout', 'front'), text: '<img onerror=alert(1)>' }],
    };
    const markup = renderToStaticMarkup(<DesignSheet design={d} view="both" />);
    expect(markup).not.toContain('<script>');
    expect(markup).not.toContain('<img');
    expect(markup).toContain('&lt;script&gt;');
    expect(markup).toContain('FINAL INSTRUCTION');
    expect(markup).not.toContain('data-handle');
    expect(markup).not.toContain('at-selection');
    expect(sheetLayout(d, 'both').height).toBeGreaterThan(1100);
  });
  it('does not include hidden elements in customer output', () => {
    const d = {
      ...newDesign(),
      elements: [{ ...makeElement('text', 'front'), hidden: true, text: 'PRIVATE HIDDEN DETAIL' }],
    };
    expect(renderToStaticMarkup(<DesignSheet design={d} view="front" />)).not.toContain(
      'PRIVATE HIDDEN DETAIL',
    );
  });
});
