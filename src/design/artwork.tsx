import { useId, type SVGProps } from 'react';
import {
  STAGE,
  type Design,
  type DesignElement,
  type Garment,
  type Selection,
  type View,
  type Pattern,
} from './model';

export type GarmentPart = { id: string; label: string; d: string };
export function garmentParts(
  design: Pick<Design, 'garment' | 'sleeves' | 'collar'>,
  view: View,
): GarmentPart[] {
  const { garment, sleeves, collar } = design;
  if (garment === 'Blank canvas') return [];
  if (garment === 'Pant')
    return [
      {
        id: 'body',
        label: 'Trouser fabric',
        d: 'M254 108 L466 108 L479 286 L491 724 L401 724 L360 322 L319 724 L229 724 L241 286 Z',
      },
      { id: 'waistband', label: 'Waistband', d: 'M254 108 L466 108 L469 146 L251 146 Z' },
    ];
  const bottom =
    garment === 'Kurta' ? 728 : garment === 'Suit' ? 493 : garment === 'Blazer' ? 593 : 650;
  const jacket = garment === 'Blazer' || garment === 'Suit';
  const parts: GarmentPart[] = [
    {
      id: 'body',
      label: garment === 'Suit' ? 'Jacket fabric' : 'Body fabric',
      d:
        jacket && view === 'front'
          ? `M267 145 L319 119 L360 255 L401 119 L453 145 L462 ${bottom - 15} Q425 ${bottom + 4} 374 ${bottom} L360 ${bottom - 20} L346 ${bottom} Q295 ${bottom + 4} 258 ${bottom - 15} Z`
          : `M267 145 L319 119 Q360 149 401 119 L453 145 L462 ${bottom - 15} Q412 ${bottom + 4} 360 ${bottom} Q308 ${bottom + 4} 258 ${bottom - 15} Z`,
    },
    {
      id: 'left-sleeve',
      label: 'Left sleeve',
      d:
        sleeves === 'short'
          ? 'M267 145 Q238 150 216 170 L151 291 L217 328 L262 256 Z'
          : 'M267 145 Q238 150 216 170 L106 414 L176 447 L262 256 Z',
    },
    {
      id: 'right-sleeve',
      label: 'Right sleeve',
      d:
        sleeves === 'short'
          ? 'M453 145 Q482 150 504 170 L569 291 L503 328 L458 256 Z'
          : 'M453 145 Q482 150 504 170 L614 414 L544 447 L458 256 Z',
    },
  ];
  if (sleeves === 'long')
    parts.push(
      { id: 'left-cuff', label: 'Left cuff', d: 'M106 402 L182 435 L167 474 Q133 466 91 441 Z' },
      { id: 'right-cuff', label: 'Right cuff', d: 'M614 402 L538 435 L553 474 Q587 466 629 441 Z' },
    );
  if (view === 'front' && collar !== 'open' && !jacket)
    parts.push({
      id: 'collar',
      label: 'Collar',
      d:
        collar === 'mandarin'
          ? 'M319 119 Q360 147 401 119 L408 147 Q360 178 312 147 Z'
          : 'M319 119 L360 165 L334 210 L300 151 Z M401 119 L360 165 L386 210 L420 151 Z',
    });
  if (garment === 'Suit')
    parts.unshift({
      id: 'trousers',
      label: 'Suit trousers',
      d: 'M287 468 L433 468 L454 738 L385 738 L360 563 L335 738 L266 738 Z',
    });
  if (jacket && view === 'front')
    parts.push(
      {
        id: 'left-pocket',
        label: 'Left hip pocket',
        d: `M277 ${bottom - 99}H330V${bottom - 82}H277Z`,
      },
      {
        id: 'right-pocket',
        label: 'Right hip pocket',
        d: `M390 ${bottom - 99}H443V${bottom - 82}H390Z`,
      },
    );
  if (jacket && view === 'front' && collar !== 'open')
    parts.push({
      id: 'lapels',
      label: 'Lapel facing',
      d: 'M319 119 L360 287 L401 119 L421 182 L391 204 L411 223 L360 287 L309 223 L329 204 L299 182 Z',
    });
  if (view === 'back')
    parts.push({
      id: 'yoke',
      label: 'Back yoke',
      d: 'M267 145 L319 119 Q360 158 401 119 L453 145 L456 222 Q360 233 264 222 Z',
    });
  return parts;
}
function lighten(hex: string, amount = 0.15) {
  const c = hex.replace('#', '');
  return (
    '#' +
    [0, 2, 4]
      .map((i) =>
        Math.round(parseInt(c.slice(i, i + 2), 16) * (1 - amount) + 255 * amount)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}
export function FabricDefs({ id, pattern }: { id: string; pattern: Pattern }) {
  return (
    <defs>
      <linearGradient id={`${id}-shade`} x1="0" y1="0" x2="1" y2=".4">
        <stop offset="0" stopColor="#ffffff" stopOpacity=".28" />
        <stop offset=".4" stopColor="#ffffff" stopOpacity="0" />
        <stop offset="1" stopColor="#102a44" stopOpacity=".12" />
      </linearGradient>
      <pattern
        id={`${id}-texture`}
        width={pattern === 'checks' ? 24 : pattern === 'dots' ? 16 : 12}
        height={pattern === 'checks' ? 24 : pattern === 'dots' ? 16 : 12}
        patternUnits="userSpaceOnUse"
      >
        {pattern === 'pinstripe' && (
          <>
            <path d="M3 0V12" stroke="#ffffff" strokeWidth="2" opacity=".6" />
            <path d="M6 0V12" stroke="#1c3750" strokeWidth=".6" opacity=".15" />
          </>
        )}
        {pattern === 'checks' && (
          <>
            <path d="M0 12H24M12 0V24" stroke="#ffffff" strokeWidth="4" opacity=".4" />
            <path d="M0 2H24M2 0V24" stroke="#153453" strokeWidth=".8" opacity=".2" />
          </>
        )}
        {pattern === 'dots' && <circle cx="8" cy="8" r="1.5" fill="#ffffff" opacity=".75" />}
      </pattern>
    </defs>
  );
}
export function GarmentArt({
  design,
  view = 'front',
  prefix,
  selection = null,
}: {
  design: Design;
  view?: View;
  prefix?: string;
  selection?: Selection;
}) {
  const unique = useId().replace(/[^a-zA-Z0-9]/g, '');
  const id = prefix || unique;
  const parts = garmentParts(design, view);
  const bottom =
    design.garment === 'Kurta'
      ? 728
      : design.garment === 'Suit'
        ? 493
        : design.garment === 'Blazer'
          ? 593
          : 650;
  const outline = '#50657d';
  return (
    <g className="at-garment">
      <FabricDefs id={id} pattern={design.fabric.pattern} />
      {parts.map((part) => (
        <g
          key={part.id}
          data-region={part.id}
          data-region-label={part.label}
          className={`at-region ${selection?.type === 'region' && selection.id === part.id ? 'at-region-selected' : ''}`}
        >
          <path
            d={part.d}
            fill={
              design.regions[part.id] ||
              (['collar', 'left-cuff', 'right-cuff'].includes(part.id)
                ? lighten(design.fabric.color)
                : design.fabric.color)
            }
            stroke={outline}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          {design.fabric.pattern !== 'solid' && (
            <path d={part.d} fill={`url(#${id}-texture)`} pointerEvents="none" />
          )}
          <path d={part.d} fill={`url(#${id}-shade)`} pointerEvents="none" />
        </g>
      ))}
      <g fill="none" stroke={outline} strokeWidth="1.1" opacity=".65" pointerEvents="none">
        {design.garment === 'Pant' ? (
          <>
            <path
              d={
                view === 'front'
                  ? 'M251 146 Q288 202 245 258 M469 146 Q432 202 475 258 M360 146 V308 Q381 300 382 279 V148 M254 165 L246 279 M466 165 L474 279'
                  : 'M271 195H328V258H271Z M392 195H449V258H392Z M360 146V322'
              }
            />
            <path d="M234 704H319 M401 704H487 M269 109V145 M302 109V145 M418 109V145 M450 109V145" />
            <circle cx="366" cy="129" r="3" fill="#f5f5ef" />
          </>
        ) : design.garment !== 'Blank canvas' ? (
          <>
            {view === 'front' ? (
              <>
                <path
                  d={
                    ['Blazer', 'Suit'].includes(design.garment)
                      ? `M360 287V${bottom - 20}`
                      : `M355 168 V${design.garment === 'Kurta' ? 380 : bottom - 1} M369 168 V${design.garment === 'Kurta' ? 380 : bottom - 1}`
                  }
                />
                {design.buttons &&
                  Array.from(
                    {
                      length:
                        design.garment === 'Kurta'
                          ? 4
                          : ['Blazer', 'Suit'].includes(design.garment)
                            ? 2
                            : 7,
                    },
                    (_, i) => (
                      <g key={i}>
                        <circle
                          cx="362"
                          cy={
                            (['Blazer', 'Suit'].includes(design.garment) ? 335 : 235) +
                            i *
                              (design.garment === 'Kurta'
                                ? 32
                                : ['Blazer', 'Suit'].includes(design.garment)
                                  ? 80
                                  : 53)
                          }
                          r="4"
                          fill="#fffdf6"
                          strokeWidth="1"
                        />
                        <path
                          d={`M360.8 ${(['Blazer', 'Suit'].includes(design.garment) ? 334 : 234) + i * (design.garment === 'Kurta' ? 32 : ['Blazer', 'Suit'].includes(design.garment) ? 80 : 53)}h2.4`}
                        />
                      </g>
                    ),
                  )}
              </>
            ) : (
              <>
                <path d={`M360 228 V${bottom - 18}`} opacity=".35" />
                <path d="M351 227L348 267 M369 227L372 267" />
              </>
            )}
            <path
              d={`M260 ${bottom - 17} Q360 ${bottom + 1} 460 ${bottom - 17}`}
              strokeDasharray="3 3"
              opacity=".7"
            />
            {design.sleeves === 'long' && (
              <>
                <path d="M103 433 L167 460 M617 433 L553 460" strokeDasharray="3 3" />
                <path d="M161 420L187 383 M559 420L533 383" />
                <circle cx="161" cy="452" r="2.5" fill="#fff" />
                <circle cx="559" cy="452" r="2.5" fill="#fff" />
              </>
            )}
            {design.sleeves === 'short' && (
              <path d="M158 279L224 316 M562 279L496 316" strokeDasharray="3 3" />
            )}
            {design.garment === 'Kurta' && <path d="M262 646V713 M458 646V713" />}
            {design.garment === 'Suit' && <path d="M276 718H332 M388 718H444 M360 500V560" />}
          </>
        ) : null}
      </g>
      {view === 'front' &&
        design.pocket !== 'none' &&
        !['Pant', 'Blank canvas'].includes(design.garment) && (
          <g
            data-region="pocket"
            data-region-label="Chest pocket"
            className={`at-region ${selection?.type === 'region' && selection.id === 'pocket' ? 'at-region-selected' : ''}`}
            transform="translate(388 282)"
          >
            <ElementDrawing
              element={{
                kind:
                  design.pocket === 'patch'
                    ? 'pocket'
                    : design.pocket === 'flap'
                      ? 'flap-pocket'
                      : 'welt-pocket',
                width: 67,
                height: design.pocket === 'welt' ? 20 : 77,
                fill: design.regions.pocket || lighten(design.fabric.color, 0.05),
                stroke: outline,
                strokeWidth: 1.5,
                text: '',
                points: [],
              }}
            />
          </g>
        )}
    </g>
  );
}
type DrawingProps = Pick<
  DesignElement,
  'kind' | 'width' | 'height' | 'fill' | 'stroke' | 'strokeWidth' | 'text' | 'points'
>;
export function textLines(text: string, width: number, fontSize: number, maxLines = 12) {
  const limit = Math.max(3, Math.floor(width / (fontSize * 0.56))),
    lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      for (let start = 0; start < Math.max(1, word.length); start += limit) {
        const piece = word.slice(start, start + limit);
        if (line.length + piece.length + 1 > limit) {
          lines.push(line);
          line = piece;
        } else line += (line ? ' ' : '') + piece;
      }
    }
    lines.push(line);
  }
  return lines.filter((line, i) => line || i === 0).slice(0, maxLines);
}
export function ElementDrawing({ element: e }: { element: DrawingProps }) {
  const { width: w, height: h, kind, fill, stroke, strokeWidth: sw } = e;
  const props = {
    fill,
    stroke,
    strokeWidth: sw,
    strokeLinejoin: 'round' as const,
    strokeLinecap: 'round' as const,
  };
  const button = (cx: number, cy: number, r: number, key?: number) => (
    <g key={key}>
      <circle cx={cx} cy={cy} r={r} {...props} fill={fill === 'none' ? '#fffdf7' : fill} />
      <circle cx={cx - r * 0.22} cy={cy} r={Math.max(0.7, r * 0.1)} fill={stroke} />
      <circle cx={cx + r * 0.22} cy={cy} r={Math.max(0.7, r * 0.1)} fill={stroke} />
    </g>
  );
  if (kind === 'rect') return <rect width={w} height={h} rx="5" {...props} />;
  if (kind === 'ellipse') return <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} {...props} />;
  if (kind === 'triangle') return <path d={`M${w / 2} 0L${w} ${h}H0Z`} {...props} />;
  if (kind === 'pocket' || kind === 'flap-pocket')
    return (
      <>
        <path d={`M0 0H${w}V${h * 0.78}L${w / 2} ${h}L0 ${h * 0.78}Z`} {...props} />
        {kind === 'flap-pocket' ? (
          <>
            <path
              d={`M0 ${h * 0.08}H${w}V${h * 0.24}L${w / 2} ${h * 0.42}L0 ${h * 0.24}Z`}
              {...props}
            />
            <circle cx={w / 2} cy={h * 0.27} r="2" fill={stroke} />
          </>
        ) : (
          <path d={`M3 ${h * 0.08}H${w - 3}`} stroke={stroke} fill="none" strokeWidth={sw * 0.6} />
        )}
        <path
          d={`M4 ${h * 0.18}V${h * 0.75}L${w / 2} ${h - 5}L${w - 4} ${h * 0.75}V${h * 0.18}`}
          fill="none"
          stroke={stroke}
          strokeWidth={sw * 0.55}
          strokeDasharray="3 3"
          opacity=".6"
        />
      </>
    );
  if (kind === 'welt-pocket')
    return (
      <>
        <path d={`M0 0H${w}V${h}H0Z`} {...props} />
        <path d={`M4 ${h / 2}H${w - 4}`} stroke={stroke} strokeWidth={sw} />
      </>
    );
  if (kind === 'collar')
    return (
      <path
        d={`M${w * 0.18} 0L${w / 2} ${h * 0.45}L${w * 0.31} ${h}L0 ${h * 0.35}Z M${w * 0.82} 0L${w / 2} ${h * 0.45}L${w * 0.69} ${h}L${w} ${h * 0.35}Z`}
        {...props}
      />
    );
  if (kind === 'band-collar')
    return (
      <>
        <path
          d={`M0 0Q${w / 2} ${h * 0.5} ${w} 0V${h * 0.7}Q${w / 2} ${h * 1.3} 0 ${h * 0.7}Z`}
          {...props}
        />
        <path d={`M${w / 2} ${h * 0.3}V${h}`} stroke={stroke} strokeWidth={sw} />
      </>
    );
  if (kind === 'cuff')
    return (
      <>
        <rect x="0" y="0" width={w} height={h} rx={h * 0.2} {...props} />
        <rect
          x="4"
          y="4"
          width={Math.max(1, w - 8)}
          height={Math.max(1, h - 8)}
          rx={h * 0.15}
          fill="none"
          stroke={stroke}
          strokeWidth={sw * 0.5}
          strokeDasharray="3 3"
        />
        {button(w * 0.82, h / 2, Math.min(4, h / 8))}
      </>
    );
  if (kind === 'button') return button(w / 2, h / 2, Math.min(w, h) * 0.44);
  if (kind === 'buttons')
    return (
      <>
        {Array.from({ length: 5 }, (_, i) =>
          button(
            w / 2,
            Math.min(w * 0.35, h / 12) + (i * (h - Math.min(w * 0.7, h / 6))) / 4,
            Math.min(w * 0.35, h / 12),
            i,
          ),
        )}
      </>
    );
  if (kind === 'line' || kind === 'seam')
    return (
      <path
        d={`M0 ${h / 2}H${w}`}
        {...props}
        fill="none"
        strokeDasharray={kind === 'seam' ? '5 5' : undefined}
      />
    );
  if (kind === 'arrow') {
    const head = Math.min(w * 0.25, 22);
    return (
      <path
        d={`M0 ${h / 2}H${w} M${w - head} ${h / 2 - Math.min(h / 2, head * 0.65)}L${w} ${h / 2}L${w - head} ${h / 2 + Math.min(h / 2, head * 0.65)}`}
        {...props}
        fill="none"
      />
    );
  }
  if (kind === 'path') {
    if (!e.points.length) return null;
    if (e.points.length === 1)
      return <circle cx={e.points[0].x * w} cy={e.points[0].y * h} r={sw / 2} fill={stroke} />;
    // A single filled ribbon keeps long, pressure-sensitive strokes fast on tablets.
    const points = e.points.map((p) => ({ ...p, x: p.x * w, y: p.y * h }));
    const sides = points.map((p, i) => {
      const a = points[Math.max(0, i - 1)],
        b = points[Math.min(points.length - 1, i + 1)],
        dx = b.x - a.x,
        dy = b.y - a.y,
        length = Math.hypot(dx, dy) || 1,
        r = (sw * (0.4 + p.p * 0.9)) / 2;
      return {
        left: `${p.x - (dy / length) * r} ${p.y + (dx / length) * r}`,
        right: `${p.x + (dy / length) * r} ${p.y - (dx / length) * r}`,
      };
    });
    return (
      <g fill={stroke}>
        <path
          d={`M${sides.map((p) => p.left).join('L')}L${sides
            .map((p) => p.right)
            .reverse()
            .join('L')}Z`}
        />
        <circle cx={points[0].x} cy={points[0].y} r={(sw * (0.4 + points[0].p * 0.9)) / 2} />
        <circle
          cx={points.at(-1)!.x}
          cy={points.at(-1)!.y}
          r={(sw * (0.4 + points.at(-1)!.p * 0.9)) / 2}
        />
      </g>
    );
  }
  const fontSize =
      kind === 'callout' ? Math.min(17, Math.max(10, h / 5)) : Math.min(40, Math.max(12, h / 2.8)),
    lines = textLines(e.text, w - (kind === 'callout' ? 24 : 0), fontSize),
    maxLines = Math.max(1, Math.floor((h - (kind === 'callout' ? 20 : 0)) / (fontSize * 1.4)));
  return (
    <>
      {kind === 'callout' && (
        <>
          <rect
            width={w}
            height={h}
            rx="9"
            fill={fill === 'none' ? '#fff8e8' : fill}
            stroke={stroke}
            strokeWidth={Math.min(sw, 2)}
            strokeOpacity=".4"
          />
          <path
            d={`M12 ${h}L6 ${h + 12}L29 ${h}`}
            fill={fill === 'none' ? '#fff8e8' : fill}
            stroke={stroke}
            strokeWidth="1"
            strokeOpacity=".4"
          />
        </>
      )}
      <text
        fill={stroke}
        fontFamily="Arial, sans-serif"
        fontSize={fontSize}
        fontWeight={kind === 'callout' ? 500 : 600}
      >
        {lines.slice(0, maxLines).map((line, i) => (
          <tspan
            key={i}
            x={kind === 'callout' ? 12 : 0}
            y={(kind === 'callout' ? 12 : 0) + fontSize + i * fontSize * 1.4}
          >
            {line}
          </tspan>
        ))}
      </text>
    </>
  );
}
export function elementTransform(e: DesignElement) {
  return `translate(${e.x + e.width / 2} ${e.y + e.height / 2}) rotate(${e.rotation}) translate(${-e.width / 2} ${-e.height / 2})`;
}
export function DesignObject({
  element: e,
  selected = false,
  interactive = false,
}: {
  element: DesignElement;
  selected?: boolean;
  interactive?: boolean;
}) {
  if (e.hidden) return null;
  return (
    <g
      transform={elementTransform(e)}
      data-object={interactive ? e.id : undefined}
      opacity={e.opacity}
      className={interactive ? 'at-design-object' : undefined}
    >
      {interactive && (
        <rect
          x={-5}
          y={-5}
          width={Math.max(14, e.width + 10)}
          height={Math.max(14, e.height + 10)}
          fill="transparent"
          stroke="none"
        />
      )}
      <g
        pointerEvents="none"
        transform={e.flipX ? `translate(${e.width} 0) scale(-1 1)` : undefined}
      >
        <ElementDrawing element={e} />
      </g>
      {selected && (
        <g opacity="1" className="at-selection" fill="#fff" stroke="#3478f6" strokeWidth="1.5">
          <rect
            x="-7"
            y="-7"
            width={e.width + 14}
            height={e.height + 14}
            fill="none"
            strokeDasharray={e.locked ? '3 4' : undefined}
            pointerEvents="none"
          />
          {!e.locked && (
            <>
              <path d={`M${e.width / 2} -7V-32`} pointerEvents="none" />
              <circle data-handle="rotate" cx={e.width / 2} cy="-38" r="11" />
              <rect
                data-handle="resize"
                x={e.width - 4}
                y={e.height - 4}
                width="20"
                height="20"
                rx="4"
              />
            </>
          )}
        </g>
      )}
    </g>
  );
}
export function Scene({
  design,
  view,
  selection = null,
  interactive = false,
  ...props
}: SVGProps<SVGSVGElement> & {
  design: Design;
  view: View;
  selection?: Selection;
  interactive?: boolean;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${STAGE.width} ${STAGE.height}`}
      {...props}
    >
      <GarmentArt design={design} view={view} selection={selection} />
      {design.elements
        .filter((e) => e.view === view)
        .map((e) => (
          <DesignObject
            key={e.id}
            element={e}
            interactive={interactive}
            selected={selection?.type === 'element' && selection.id === e.id}
          />
        ))}
    </svg>
  );
}
export function ElementThumb({ kind }: { kind: DesignElement['kind'] }) {
  return (
    <svg viewBox="-12 -15 125 95" aria-hidden="true">
      <ElementDrawing
        element={{
          kind,
          width: kind === 'button' ? 50 : 100,
          height: ['line', 'seam', 'welt-pocket'].includes(kind)
            ? 15
            : kind === 'buttons'
              ? 72
              : 58,
          fill: ['rect', 'ellipse', 'triangle'].includes(kind)
            ? '#e9f0fa'
            : kind === 'callout'
              ? '#fdf2d9'
              : '#edf3f8',
          stroke: '#6e88a8',
          strokeWidth: 1.8,
          text: 'Add a note',
          points: [],
        }}
      />
    </svg>
  );
}
export function GarmentThumb({ garment }: { garment: Garment }) {
  return (
    <Scene
      design={{
        title: '',
        garment,
        fabric: { color: '#d6e3f0', pattern: 'solid' },
        regions: {},
        collar: 'point',
        sleeves: 'long',
        pocket: 'patch',
        buttons: true,
        notes: '',
        elements: [],
      }}
      view="front"
      aria-hidden="true"
    />
  );
}
export function sheetLayout(design: Design, view: View | 'both', includeNotes = true) {
  const width = view === 'both' ? 1440 : 840;
  const titleLines = textLines(design.title || 'Untitled design', width - 92, 29, 4);
  const titleExtra = (titleLines.length - 1) * 35;
  const notesLines =
    includeNotes && design.notes ? textLines(design.notes, width - 92, 12, 100) : [];
  const notesExtra = Math.max(0, notesLines.length - 2) * 19;
  return {
    width,
    height: 1100 + titleExtra + notesExtra,
    titleExtra,
    titleLines,
    notesLines,
    notesExtra,
  };
}
export function DesignSheet({
  design,
  view,
  includeNotes = true,
}: {
  design: Design;
  view: View | 'both';
  includeNotes?: boolean;
}) {
  const both = view === 'both';
  const { width, height, titleExtra, titleLines, notesLines, notesExtra } = sheetLayout(
    design,
    view,
    includeNotes,
  );
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="Customer garment design preview"
    >
      <rect width={width} height={height} fill="#ffffff" />
      <text
        x="46"
        y="48"
        fill="#7290ae"
        fontFamily="Arial,sans-serif"
        fontSize="12"
        letterSpacing="3"
      >
        KOTALABS / DESIGN STUDIO
      </text>
      <text
        x="46"
        y="93"
        fill="#173553"
        fontFamily="Arial,sans-serif"
        fontSize="29"
        fontWeight="700"
      >
        {titleLines.map((line, i) => (
          <tspan key={i} x="46" dy={i ? 35 : 0}>
            {line}
          </tspan>
        ))}
      </text>
      <text x="46" y={122 + titleExtra} fill="#8495a7" fontFamily="Arial,sans-serif" fontSize="13">
        {design.garment} ·{' '}
        {design.fabric.pattern === 'solid' ? 'Solid fabric' : design.fabric.pattern} ·{' '}
        {design.sleeves === 'long' ? 'Long' : 'Short'} sleeves · 2D style preview
      </text>
      <path d={`M46 ${148 + titleExtra}H${width - 46}`} stroke="#e7edf3" />
      {(both ? (['front', 'back'] as const) : [view as View]).map((v, i) => (
        <g key={v} transform={`translate(${both ? 18 + i * 702 : 60} ${165 + titleExtra})`}>
          <Scene design={design} view={v} x="0" y="0" width={both ? 702 : 720} height="800" />
          <text
            x={both ? 351 : 360}
            y="815"
            textAnchor="middle"
            fontFamily="Arial,sans-serif"
            fontSize="11"
            fill="#94a3b3"
            letterSpacing="3"
          >
            {v.toUpperCase()} VIEW
          </text>
        </g>
      ))}
      <path d={`M46 ${1008 + titleExtra}H${width - 46}`} stroke="#e7edf3" />
      {notesLines.length ? (
        <text
          x="46"
          y={1034 + titleExtra}
          fill="#506780"
          fontFamily="Arial,sans-serif"
          fontSize="12"
        >
          {notesLines.map((line, i) => (
            <tspan key={i} x="46" dy={i ? 19 : 0}>
              {line}
            </tspan>
          ))}
        </text>
      ) : (
        <text
          x="46"
          y={1039 + titleExtra}
          fill="#93a1af"
          fontFamily="Arial,sans-serif"
          fontSize="11"
        >
          Visual reference only. Confirm measurements and construction with your tailor.
        </text>
      )}
      <text
        x="46"
        y={1080 + titleExtra + notesExtra}
        fill="#9aa8b5"
        fontFamily="Arial,sans-serif"
        fontSize="10"
      >
        Colours may vary by screen and fabric. Not a scaled cutting pattern.
      </text>
      <text
        x={width - 46}
        y={1080 + titleExtra + notesExtra}
        textAnchor="end"
        fill="#7f94a9"
        fontFamily="Arial,sans-serif"
        fontSize="11"
      >
        Made to measure. Made for you.
      </text>
    </svg>
  );
}
