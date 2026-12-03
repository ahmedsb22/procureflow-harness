import clsx from "clsx";
import type { Tone } from "@/lib/format";

const STROKE: Record<Tone, string> = {
  emerald: "#34D399",
  amber: "#FBBF24",
  rose: "#FB7185",
  sky: "#7DD3FC",
  violet: "#A78BFA",
  slate: "#5C6A7C",
};

export function Sparkline({
  values,
  tone = "emerald",
  className,
}: {
  values: number[];
  tone?: Tone;
  className?: string;
}) {
  if (values.length < 2) return null;
  const width = 88;
  const height = 30;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const points = values.map((value, index) => {
    const x = (index / (values.length - 1)) * width;
    const y = height - ((value - min) / range) * (height - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={clsx("h-7 w-[88px]", className)}
      aria-hidden="true"
    >
      <polyline
        points={points.join(" ")}
        fill="none"
        stroke={STROKE[tone]}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.85"
      />
    </svg>
  );
}

export function AreaChart({
  id,
  data,
  currencySymbol = "€",
  secondaryLabel,
}: {
  id: string;
  data: { label: string; value: number; secondary?: number }[];
  currencySymbol?: string;
  secondaryLabel?: string;
}) {
  const width = 760;
  const height = 250;
  const pad = { top: 18, right: 12, bottom: 26, left: 44 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = Math.max(...data.map((point) => point.value), 1) * 1.12;
  const stepX = data.length > 1 ? innerW / (data.length - 1) : innerW;

  const coords = data.map((point, index) => ({
    x: pad.left + index * stepX,
    y: pad.top + innerH - (point.value / max) * innerH,
  }));

  const linePath = coords
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join(" ");
  const baseline = pad.top + innerH;
  const areaPath = `${linePath} L${coords[coords.length - 1]?.x ?? 0},${baseline} L${coords[0]?.x ?? 0},${baseline} Z`;

  const gridLines = [0, 0.25, 0.5, 0.75, 1];
  const last = data[data.length - 1];
  const previous = data[data.length - 2];
  const change =
    last && previous && previous.value > 0
      ? ((last.value - previous.value) / previous.value) * 100
      : 0;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <p className="label">Monthly spend under management</p>
          <p className="num mt-1 text-[24px] font-semibold leading-none tracking-tight text-ink">
            {currencySymbol}
            {(data.reduce((sum, point) => sum + point.value, 0) / 100 / 1_000_000).toFixed(2)}M
          </p>
        </div>
        <div className="flex items-center gap-4 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" /> Spend
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-amber" /> {secondaryLabel ?? "Exceptions"}
          </span>
          <span
            className={clsx(
              "num rounded-md border px-1.5 py-0.5 text-[10.5px]",
              change >= 0
                ? "border-accent/25 bg-accent/10 text-accent"
                : "border-rose/25 bg-rose/10 text-rose",
            )}
          >
            {change >= 0 ? "+" : ""}
            {change.toFixed(1)}% MoM
          </span>
        </div>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label="Monthly procurement spend trend"
      >
        <defs>
          <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#34D399" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#34D399" stopOpacity="0" />
          </linearGradient>
        </defs>

        {gridLines.map((ratio) => {
          const y = pad.top + innerH * ratio;
          const value = max * (1 - ratio);
          return (
            <g key={ratio}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke="#1C2735"
                strokeWidth="1"
                strokeDasharray={ratio === 1 ? "0" : "3 5"}
              />
              <text x={pad.left - 8} y={y + 3} textAnchor="end" fill="#5C6A7C" fontSize="9.5">
                {currencySymbol}
                {Math.round(value / 100 / 1000)}k
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill={`url(#${id}-fill)`} />
        <path
          d={linePath}
          fill="none"
          stroke="#34D399"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {coords.map((point, index) => {
          const datum = data[index];
          return (
            <g key={datum?.label ?? index}>
              <circle cx={point.x} cy={point.y} r="3" fill="#070A0F" stroke="#34D399" strokeWidth="1.75" />
              <text
                x={point.x}
                y={height - 8}
                textAnchor="middle"
                fill="#5C6A7C"
                fontSize="9.5"
              >
                {datum?.label}
              </text>
            </g>
          );
        })}

        {data.map((point, index) => {
          if (point.secondary === undefined) return null;
          const maxSecondary = Math.max(...data.map((entry) => entry.secondary ?? 0), 1);
          const x = pad.left + index * stepX;
          const barHeight = ((point.secondary ?? 0) / maxSecondary) * 22;
          return (
            <rect
              key={`secondary-${point.label}`}
              x={x - 4}
              y={baseline - barHeight}
              width="8"
              height={barHeight}
              rx="1.5"
              fill="#FBBF24"
              opacity="0.55"
            />
          );
        })}
      </svg>
    </div>
  );
}

export function BarList({
  items,
  currencySymbol = "€",
}: {
  items: { label: string; value: number; tone?: Tone }[];
  currencySymbol?: string;
}) {
  const max = Math.max(...items.map((item) => item.value), 1);
  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item.label}>
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <span className="truncate text-[12px] text-ink">{item.label}</span>
            <span className="num shrink-0 text-[11.5px] text-muted">
              {currencySymbol}
              {(item.value / 100 / 1000).toFixed(1)}k
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-elevated">
            <div
              className="h-full rounded-full"
              style={{
                width: `${(item.value / max) * 100}%`,
                backgroundColor: STROKE[item.tone ?? "emerald"],
                opacity: 0.8,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Donut({
  segments,
  centerLabel,
  centerValue,
}: {
  segments: { label: string; value: number; tone: Tone }[];
  centerLabel: string;
  centerValue: string;
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0) || 1;
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex items-center gap-5">
      <svg viewBox="0 0 90 90" className="h-[92px] w-[92px] -rotate-90">
        <circle cx="45" cy="45" r={radius} fill="none" stroke="#16202E" strokeWidth="10" />
        {segments.map((segment) => {
          const length = (segment.value / total) * circumference;
          const circle = (
            <circle
              key={segment.label}
              cx="45"
              cy="45"
              r={radius}
              fill="none"
              stroke={STROKE[segment.tone]}
              strokeWidth="10"
              strokeDasharray={`${length} ${circumference - length}`}
              strokeDashoffset={-offset}
              strokeLinecap="butt"
            />
          );
          offset += length;
          return circle;
        })}
      </svg>
      <div className="min-w-0">
        <p className="num text-[22px] font-semibold leading-none tracking-tight text-ink">
          {centerValue}
        </p>
        <p className="mt-1 text-[11px] text-muted">{centerLabel}</p>
        <ul className="mt-3 space-y-1">
          {segments.map((segment) => (
            <li key={segment.label} className="flex items-center gap-1.5 text-[10.5px] text-muted">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: STROKE[segment.tone] }}
              />
              {segment.label}
              <span className="num text-subtle">{segment.value}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
