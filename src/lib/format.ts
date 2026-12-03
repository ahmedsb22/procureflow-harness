export type Tone = "emerald" | "amber" | "rose" | "sky" | "violet" | "slate";

export const TONE_DOT: Record<Tone, string> = {
  emerald: "bg-accent",
  amber: "bg-amber",
  rose: "bg-rose",
  sky: "bg-blue",
  violet: "bg-violet",
  slate: "bg-subtle",
};

export const TONE_TEXT: Record<Tone, string> = {
  emerald: "text-accent",
  amber: "text-amber",
  rose: "text-rose",
  sky: "text-blue",
  violet: "text-violet",
  slate: "text-muted",
};

export const TONE_CHIP: Record<Tone, string> = {
  emerald: "border-accent/25 bg-accent/10 text-accent",
  amber: "border-amber/25 bg-amber/10 text-amber",
  rose: "border-rose/25 bg-rose/10 text-rose",
  sky: "border-blue/25 bg-blue/10 text-blue",
  violet: "border-violet/25 bg-violet/10 text-violet",
  slate: "border-line bg-raised text-muted",
};

export function invoiceStatus(status: string): { label: string; tone: Tone } {
  switch (status) {
    case "PAID":
      return { label: "Settled", tone: "emerald" };
    case "PENDING_APPROVAL":
      return { label: "Awaiting approval", tone: "amber" };
    case "BLOCKED":
      return { label: "Blocked", tone: "rose" };
    case "REJECTED":
      return { label: "Rejected", tone: "rose" };
    case "PROCESSING":
      return { label: "Processing", tone: "sky" };
    default:
      return { label: status, tone: "slate" };
  }
}

export function matchStatus(status: string): { label: string; tone: Tone } {
  switch (status) {
    case "MATCHED":
      return { label: "Matched", tone: "emerald" };
    case "PRICE_VARIANCE":
      return { label: "Price variance", tone: "amber" };
    case "QUANTITY_VARIANCE":
      return { label: "Qty variance", tone: "amber" };
    case "PRICE_AND_QUANTITY_VARIANCE":
      return { label: "Price + qty variance", tone: "amber" };
    case "INVALID":
      return { label: "Invalid", tone: "rose" };
    default:
      return { label: status, tone: "slate" };
  }
}

export function approvalStatus(status: string): { label: string; tone: Tone } {
  switch (status) {
    case "PENDING":
      return { label: "Pending", tone: "amber" };
    case "APPROVED":
      return { label: "Approved", tone: "emerald" };
    case "REJECTED":
      return { label: "Rejected", tone: "rose" };
    case "INVALIDATED":
      return { label: "Invalidated", tone: "rose" };
    case "EXPIRED":
      return { label: "Expired", tone: "slate" };
    default:
      return { label: status, tone: "slate" };
  }
}

export function humanize(value: string): string {
  return value
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^\w/, (character) => character.toUpperCase());
}

export function relativeTime(isoDate: string, now = Date.now()): string {
  const diffMs = now - new Date(isoDate).getTime();
  const future = diffMs < 0;
  const minutes = Math.round(Math.abs(diffMs) / 60_000);
  const format = (value: number, unit: string) =>
    `${value} ${unit}${value === 1 ? "" : "s"}${future ? " from now" : " ago"}`;

  if (minutes < 1) return "just now";
  if (minutes < 60) return format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return format(hours, "hour");
  const days = Math.round(hours / 24);
  if (days < 30) return format(days, "day");
  const months = Math.round(days / 30);
  return format(months, "month");
}

export function formatDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTime(isoDate: string): string {
  return new Date(isoDate).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}
