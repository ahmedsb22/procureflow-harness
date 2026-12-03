import clsx from "clsx";
import type { ReactNode } from "react";
import type { Currency } from "@/domain/model";
import { formatMoney } from "@/domain/money";
import { TONE_CHIP, TONE_DOT, type Tone } from "@/lib/format";
import { Sparkline } from "./charts";

export function Card({
  children,
  className,
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={clsx("panel", className)}>
      {children}
    </section>
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
  eyebrow,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  eyebrow?: string;
  className?: string;
}) {
  return (
    <header className={clsx("panel-header", className)}>
      <div className="min-w-0">
        {eyebrow ? <p className="eyebrow mb-1">{eyebrow}</p> : null}
        <h2 className="truncate text-[13.5px] font-semibold tracking-tight text-ink">
          {title}
        </h2>
        {subtitle ? <p className="mt-0.5 text-[12px] text-muted">{subtitle}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}

export function Badge({
  children,
  tone = "slate",
  dot = false,
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10.5px] font-medium tracking-wide",
        TONE_CHIP[tone],
        className,
      )}
    >
      {dot ? (
        <span className={clsx("h-1.5 w-1.5 rounded-full", TONE_DOT[tone])} />
      ) : null}
      {children}
    </span>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-col justify-between gap-4 md:flex-row md:items-end">
      <div className="max-w-3xl">
        <p className="eyebrow mb-2 flex items-center gap-2">
          <span className="h-px w-6 bg-accent/50" />
          {eyebrow}
        </p>
        <h1 className="text-balance text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink md:text-[30px]">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Money({
  minor,
  currency = "EUR",
  compact = false,
  className,
}: {
  minor: number;
  currency?: Currency;
  compact?: boolean;
  className?: string;
}) {
  return (
    <span className={clsx("num", className)}>
      {formatMoney(minor, currency, { compact })}
    </span>
  );
}

export function MetricCard({
  label,
  value,
  hint,
  delta,
  tone = "emerald",
  spark,
  icon,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  delta?: { value: string; direction: "up" | "down" | "flat"; good?: boolean };
  tone?: Tone;
  spark?: number[];
  icon?: ReactNode;
}) {
  const deltaTone =
    delta?.direction === "flat"
      ? "text-muted"
      : delta?.good === false
        ? "text-rose"
        : "text-accent";
  return (
    <Card className="relative overflow-hidden p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="label">{label}</p>
        {icon ? <span className="text-subtle">{icon}</span> : null}
      </div>
      <div className="mt-3 flex items-end justify-between gap-4">
        <div>
          <p className="num text-[26px] font-semibold leading-none tracking-tight text-ink">
            {value}
          </p>
          {hint ? <p className="mt-2 text-[11.5px] text-subtle">{hint}</p> : null}
        </div>
        {spark ? <Sparkline values={spark} tone={tone} className="mb-1" /> : null}
      </div>
      {delta ? (
        <p className={clsx("mt-3 text-[11px] font-medium", deltaTone)}>
          {delta.direction === "up" ? "▲" : delta.direction === "down" ? "▼" : "•"}{" "}
          {delta.value}
        </p>
      ) : null}
    </Card>
  );
}

export function Progress({
  value,
  tone = "emerald",
  className,
}: {
  value: number;
  tone?: Tone;
  className?: string;
}) {
  const bar = {
    emerald: "bg-accent",
    amber: "bg-amber",
    rose: "bg-rose",
    sky: "bg-blue",
    violet: "bg-violet",
    slate: "bg-subtle",
  }[tone];
  return (
    <div className={clsx("h-1.5 w-full overflow-hidden rounded-full bg-elevated", className)}>
      <div
        className={clsx("h-full rounded-full transition-all", bar)}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

export function EmptyState({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      {icon ? (
        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-raised text-muted">
          {icon}
        </div>
      ) : null}
      <div>
        <p className="text-[13px] font-medium text-ink">{title}</p>
        <p className="mx-auto mt-1 max-w-md text-[12px] leading-relaxed text-muted">
          {description}
        </p>
      </div>
      {action}
    </div>
  );
}

export function InfoRow({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx("flex items-start justify-between gap-4 py-2.5", className)}>
      <dt className="shrink-0 text-[11.5px] text-subtle">{label}</dt>
      <dd className="min-w-0 text-right text-[12px] text-ink">{children}</dd>
    </div>
  );
}

export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" }) {
  const letters = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span
      className={clsx(
        "inline-flex items-center justify-center rounded-full border border-accent/25 bg-accent/10 font-semibold text-accent",
        size === "sm" ? "h-6 w-6 text-[9px]" : "h-8 w-8 text-[10px]",
      )}
    >
      {letters}
    </span>
  );
}

export function ButtonLink({
  href,
  children,
  variant = "secondary",
  className,
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "secondary" | "ghost";
  className?: string;
}) {
  return (
    <a
      href={href}
      className={clsx(
        "focus-ring inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-[12px] font-medium transition-colors",
        variant === "primary" &&
          "border-accent/30 bg-accent/15 text-accent hover:bg-accent/20",
        variant === "secondary" &&
          "border-line bg-raised text-ink hover:border-line hover:bg-elevated",
        variant === "ghost" &&
          "border-transparent bg-transparent text-muted hover:bg-raised hover:text-ink",
        className,
      )}
    >
      {children}
    </a>
  );
}

export function CheckRow({
  status,
  name,
  detail,
}: {
  status: "PASS" | "WARN" | "FAIL";
  name: string;
  detail: string;
}) {
  const tone: Tone = status === "PASS" ? "emerald" : status === "WARN" ? "amber" : "rose";
  return (
    <div className="flex items-start gap-3 py-2.5">
      <span
        className={clsx(
          "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[9px] font-bold",
          TONE_CHIP[tone],
        )}
      >
        {status === "PASS" ? "✓" : status === "WARN" ? "!" : "×"}
      </span>
      <div className="min-w-0">
        <p className="text-[12px] font-medium text-ink">{name}</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{detail}</p>
      </div>
    </div>
  );
}
