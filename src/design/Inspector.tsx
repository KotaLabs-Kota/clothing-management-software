import {
  Copy,
  FlipHorizontal2,
  Trash2,
  LockKeyhole,
  UnlockKeyhole,
  ChevronUp,
  ChevronDown,
  Palette,
  SlidersHorizontal,
} from 'lucide-react';
import { Field } from '../components/ui';
import { garmentParts } from './artwork';
import {
  clamp,
  fabrics,
  type Design,
  type DesignElement,
  type Selection,
  type View,
  type Pattern,
} from './model';
export function FabricPalette({
  value,
  onChange,
  label = 'Fabric colour',
}: {
  value: string;
  onChange: (color: string) => void;
  label?: string;
}) {
  return (
    <div className="at-palette-control">
      <div className="at-label-row">
        <span>{label}</span>
        <code>{value.toUpperCase()}</code>
      </div>
      <div className="at-fabric-swatches">
        {fabrics.map((f) => (
          <button
            key={f.color}
            type="button"
            aria-label={`${label}: ${f.name}`}
            title={f.name}
            className={value.toLowerCase() === f.color ? 'chosen' : ''}
            style={{ background: f.color }}
            onClick={() => onChange(f.color)}
          >
            <span>{value.toLowerCase() === f.color ? '✓' : ''}</span>
          </button>
        ))}
      </div>
      <label className="at-custom-colour">
        <input
          aria-label={`Custom ${label.toLowerCase()}`}
          type="color"
          value={value === 'none' ? '#ffffff' : value}
          onChange={(e) => onChange(e.target.value)}
        />
        <span>Choose a custom colour</span>
        <Palette size={14} />
      </label>
    </div>
  );
}
export function FabricPanel({
  design,
  view,
  target,
  setTarget,
  onColor,
  onPattern,
}: {
  design: Design;
  view: View;
  target: string;
  setTarget: (id: string) => void;
  onColor: (color: string) => void;
  onPattern: (pattern: Pattern) => void;
}) {
  const regions = garmentParts(design, view);
  if (
    design.pocket !== 'none' &&
    view === 'front' &&
    !['Pant', 'Blank canvas'].includes(design.garment)
  )
    regions.push({ id: 'pocket', label: 'Chest pocket', d: '' });
  return (
    <>
      <div className="at-panel-caption">
        <span>COLOUR & TEXTURE</span>
        <h3>Make it their colour.</h3>
        <p>Try a fabric, then tap a section to add a contrasting detail.</p>
      </div>
      {design.garment === 'Blank canvas' ? (
        <p className="at-muted-note">
          Choose a garment to colour fabric sections. Use the fill tool for shapes on a blank
          canvas.
        </p>
      ) : (
        <>
          <Field label="Apply colour to">
            <select
              aria-label="Fabric colour target"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            >
              <option value="all">Entire garment</option>
              {regions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
          <FabricPalette
            value={
              target === 'all' ? design.fabric.color : design.regions[target] || design.fabric.color
            }
            onChange={onColor}
          />
          <div className="at-divider" />
          <div className="at-label-row">
            <span>Fabric pattern</span>
            <small>All sections</small>
          </div>
          <div className="at-pattern-grid">
            {(['solid', 'pinstripe', 'checks', 'dots'] as const).map((p) => (
              <button
                key={p}
                aria-label={`Fabric pattern: ${p}`}
                aria-pressed={design.fabric.pattern === p}
                className={design.fabric.pattern === p ? 'chosen' : ''}
                onClick={() => onPattern(p)}
              >
                <i className={`at-pattern-${p}`} style={{ backgroundColor: design.fabric.color }} />
                <span>{p === 'pinstripe' ? 'Stripes' : p[0].toUpperCase() + p.slice(1)}</span>
              </button>
            ))}
          </div>
          <p className="at-muted-note">
            On-screen colours are a guide. Always confirm with a real fabric swatch.
          </p>
        </>
      )}
    </>
  );
}
export default function Inspector({
  design,
  selection,
  onPatch,
  onRegion,
  duplicate,
  remove,
  reorder,
  view,
}: {
  design: Design;
  selection: Selection;
  onPatch: (patch: Partial<DesignElement>) => void;
  onRegion: (color: string | null) => void;
  duplicate: () => void;
  remove: () => void;
  reorder: (direction: 'up' | 'down') => void;
  view: View;
}) {
  const element =
    selection?.type === 'element' ? design.elements.find((e) => e.id === selection.id) : undefined;
  if (selection?.type === 'region')
    return (
      <>
        <div className="at-inspector-heading">
          <span className="at-inspector-icon">
            <Palette size={19} />
          </span>
          <div>
            <h3>{selection.label}</h3>
            <p>Garment section</p>
          </div>
        </div>
        <FabricPalette
          label="Section colour"
          value={design.regions[selection.id] || design.fabric.color}
          onChange={onRegion}
        />
        <button className="at-inline-link" onClick={() => onRegion(null)}>
          Match the main fabric
        </button>
        <div className="at-inspector-tip">
          Colour each section independently. Try a contrast collar, cuffs, or pocket to help the
          customer compare styles.
        </div>
      </>
    );
  if (!element)
    return (
      <>
        <div className="at-inspector-heading">
          <span className="at-inspector-icon">
            <SlidersHorizontal size={19} />
          </span>
          <div>
            <h3>The finishing touches</h3>
            <p>Your design, down to the details</p>
          </div>
        </div>
        <div className="at-inspector-placeholder">
          <svg width="100" height="100" viewBox="0 0 100 100" aria-hidden="true">
            <rect
              x="22"
              y="22"
              width="56"
              height="56"
              rx="6"
              fill="#f2f6fd"
              stroke="#adc4e8"
              strokeDasharray="4 4"
            />
            {[
              [22, 22],
              [78, 22],
              [22, 78],
              [78, 78],
            ].map(([x, y], i) => (
              <rect
                key={i}
                x={x - 4}
                y={y - 4}
                width="8"
                height="8"
                rx="2"
                fill="#fff"
                stroke="#86aae3"
              />
            ))}
            <path d="m47 40 21 16-10 2-5 10Z" fill="#608bd0" />
          </svg>
          <h4>Tap a detail to edit it</h4>
          <p>
            Move, resize, recolour or rotate any added element. Tap the garment to colour a section.
          </p>
        </div>
        <div className="at-inspector-steps">
          <span>
            <b>1</b>Choose your garment
          </span>
          <span>
            <b>2</b>Add fabric & design details
          </span>
          <span>
            <b>3</b>Preview with your customer
          </span>
        </div>
        <div className="at-inspector-tip">
          Keep it clear: add a short note or arrow for anything your tailor needs to know.
        </div>
      </>
    );
  const disabled = element.locked;
  return (
    <>
      <div className="at-inspector-heading">
        <span className="at-inspector-icon">
          <SlidersHorizontal size={19} />
        </span>
        <div>
          <h3>{element.label}</h3>
          <p>
            {view === 'front' ? 'Front' : 'Back'} view ·{' '}
            {element.locked ? 'Locked' : 'Editable element'}
          </p>
        </div>
        <button
          className="at-icon-button"
          aria-label={element.locked ? 'Unlock element' : 'Lock element'}
          onClick={() => onPatch({ locked: !element.locked })}
        >
          {element.locked ? <LockKeyhole size={16} /> : <UnlockKeyhole size={16} />}
        </button>
      </div>
      <Field label="Layer name">
        <input
          aria-label="Element name"
          maxLength={100}
          value={element.label}
          disabled={disabled}
          onChange={(e) => onPatch({ label: e.target.value })}
        />
      </Field>
      {(element.kind === 'text' || element.kind === 'callout') && (
        <Field label="Design note">
          <textarea
            aria-label="Element text"
            rows={3}
            maxLength={500}
            disabled={disabled}
            value={element.text}
            onChange={(e) => onPatch({ text: e.target.value })}
          />
        </Field>
      )}
      <fieldset disabled={disabled} className="at-property-fields">
        <div className="at-property-grid">
          {[
            { key: 'width', label: 'Width', min: 18, max: 680 },
            { key: 'height', label: 'Height', min: 12, max: 760 },
            { key: 'x', label: 'Position X', min: -720, max: 1440 },
            { key: 'y', label: 'Position Y', min: -820, max: 1640 },
            { key: 'rotation', label: 'Rotation', min: -180, max: 180 },
            { key: 'strokeWidth', label: 'Line weight', min: 0.5, max: 32 },
          ].map((f) => (
            <Field key={f.key} label={f.label}>
              <div className="at-number-unit">
                <input
                  aria-label={`Element ${f.label.toLowerCase()}`}
                  type="number"
                  min={f.min}
                  max={f.max}
                  step={f.key === 'strokeWidth' ? 0.5 : 1}
                  value={Math.round(Number(element[f.key as keyof DesignElement]) * 10) / 10}
                  onChange={(e) => {
                    if (e.target.value && Number.isFinite(+e.target.value))
                      onPatch({ [f.key]: clamp(+e.target.value, f.min, f.max) });
                  }}
                />
                <span>{f.key === 'rotation' ? '°' : 'px'}</span>
              </div>
            </Field>
          ))}
        </div>
        <div className="at-element-colours">
          <Field label="Fill colour">
            <input
              aria-label="Element fill colour"
              type="color"
              value={element.fill === 'none' ? '#ffffff' : element.fill}
              onChange={(e) => onPatch({ fill: e.target.value })}
            />
          </Field>
          <Field
            label={
              ['path', 'line', 'arrow', 'seam', 'text'].includes(element.kind)
                ? 'Ink colour'
                : 'Outline colour'
            }
          >
            <input
              aria-label="Element outline colour"
              type="color"
              value={element.stroke}
              onChange={(e) => onPatch({ stroke: e.target.value })}
            />
          </Field>
        </div>
        <label className="at-checkbox-label">
          <input
            type="checkbox"
            checked={element.fill === 'none'}
            onChange={(e) => onPatch({ fill: e.target.checked ? 'none' : design.fabric.color })}
          />
          No fill / transparent
        </label>
        <Field label={`Opacity · ${Math.round(element.opacity * 100)}%`}>
          <input
            aria-label="Element opacity"
            type="range"
            min=".1"
            max="1"
            step=".05"
            value={element.opacity}
            onChange={(e) => onPatch({ opacity: +e.target.value })}
          />
        </Field>
        <div className="at-object-actions">
          <button onClick={() => onPatch({ flipX: !element.flipX })}>
            <FlipHorizontal2 size={16} />
            Flip
          </button>
          <button onClick={() => reorder('up')}>
            <ChevronUp size={16} />
            Forward
          </button>
          <button onClick={() => reorder('down')}>
            <ChevronDown size={16} />
            Backward
          </button>
        </div>
      </fieldset>
      <div className="at-selection-actions">
        <button onClick={duplicate}>
          <Copy size={16} />
          Duplicate
        </button>
        <button className="at-danger" disabled={disabled} onClick={remove}>
          <Trash2 size={16} />
          Delete
        </button>
      </div>
      <p className="at-muted-note">
        Drag to move. Use the corner handle to resize and the round handle to rotate. Dimensions
        here describe the sketch, not garment measurements.
      </p>
    </>
  );
}
