import type { ReactNode } from 'react';
import type { ShownReading } from './use-reading';

const START = -125;
const SWEEP = 250;
const ZONE_COLORS = { ok: 'stroke-ok', bad: 'stroke-bad' } as const;

export interface DialScale {
  readonly min: number;
  readonly max: number;
  readonly major: number;
  readonly minor: number;
  /** Printed numbers are divided by this, for example 1000 for rpm. */
  readonly divisor?: number;
  readonly zones: readonly {
    readonly from: number;
    readonly to: number;
    readonly kind: keyof typeof ZONE_COLORS;
  }[];
}

function polar(radius: number, degrees: number) {
  const radians = ((degrees - 90) * Math.PI) / 180;
  return { x: radius * Math.cos(radians), y: radius * Math.sin(radians) };
}

function arc(radius: number, from: number, to: number): string {
  const start = polar(radius, from);
  const end = polar(radius, to);
  const large = to - from > 180 ? 1 : 0;
  return `M${start.x} ${start.y}A${radius} ${radius} 0 ${large} 1 ${end.x} ${end.y}`;
}

function DialFace({ scale }: { scale: DialScale }) {
  const { min, max, major, minor, divisor = 1, zones } = scale;
  const angle = (value: number) => START + ((value - min) / (max - min)) * SWEEP;
  const ticks = Array.from(
    { length: Math.round((max - min) / minor) + 1 },
    (_, index) => min + index * minor,
  );
  return (
    <>
      <path
        d={arc(186, START, START + SWEEP)}
        className="fill-none stroke-[#50616c] stroke-2"
      />
      {zones.map(({ from, to, kind }) => (
        <path
          key={from}
          d={arc(186, angle(from), angle(to))}
          className={`fill-none stroke-8 ${ZONE_COLORS[kind]}`}
        />
      ))}
      {ticks.map((value) => {
        const isMajor = Math.abs((value - min) % major) < 1e-6;
        const outer = polar(178, angle(value));
        const inner = polar(isMajor ? 156 : 168, angle(value));
        const label = polar(134, angle(value));
        return (
          <g key={value}>
            <line
              x1={outer.x}
              y1={outer.y}
              x2={inner.x}
              y2={inner.y}
              className={
                isMajor ? 'stroke-ink stroke-3' : 'stroke-[#71838e] stroke-[1.5]'
              }
            />
            {isMajor && (
              <text
                x={label.x}
                y={label.y + 8}
                textAnchor="middle"
                className="fill-ink text-[23px] font-semibold max-lg:hidden"
              >
                {value / divisor}
              </text>
            )}
          </g>
        );
      })}
    </>
  );
}

export function Dial({
  name,
  label,
  unit,
  reading: { value, text, outdated },
  scale,
  children,
}: {
  name: string;
  label: string;
  unit: string;
  reading: ShownReading;
  scale: DialScale;
  children?: ReactNode;
}) {
  const ratio =
    value === undefined
      ? undefined
      : Math.min(1, Math.max(0, (value - scale.min) / (scale.max - scale.min)));
  return (
    <div
      data-testid={`reading-${name}`}
      data-outdated={outdated}
      className="relative grid h-full place-items-center"
    >
      <svg
        viewBox="-200 -200 400 330"
        aria-hidden="true"
        className={`size-full max-h-[60vh] ${outdated ? 'opacity-45' : ''}`}
      >
        <DialFace scale={scale} />
        {ratio !== undefined && (
          <path
            d="M-5 -112L5 -112L2 -178L-2 -178Z"
            className="fill-needle transition-transform duration-150 ease-linear"
            style={{ transform: `rotate(${START + ratio * SWEEP}deg)` }}
          />
        )}
      </svg>
      <div className="absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-[38%] flex-col items-center text-center">
        <p className="text-dim lg:text-xl">{label}</p>
        <p
          className={`reading text-[clamp(2.25rem,6vw,6.5rem)] ${outdated ? 'opacity-45' : ''}`}
        >
          {text}
        </p>
        <p className="text-dim lg:text-xl">{unit}</p>
        {children && (
          <div className="absolute top-full pt-2 leading-tight lg:pt-4">{children}</div>
        )}
      </div>
    </div>
  );
}
