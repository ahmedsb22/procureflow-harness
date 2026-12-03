import type { Currency } from "./model";

const SYMBOLS: Record<Currency, string> = {
  EUR: "€",
  USD: "$",
  GBP: "£",
};

export function currencySymbol(currency: Currency): string {
  return SYMBOLS[currency] ?? currency;
}

/**
 * Format integer minor units for display. All amounts in the harness are
 * stored as cents so arithmetic never touches IEEE-754 floats.
 */
export function formatMoney(
  minor: number,
  currency: Currency = "EUR",
  options: { compact?: boolean; sign?: boolean } = {},
): string {
  const value = minor / 100;
  const formatter = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: options.compact ? 0 : 2,
    maximumFractionDigits: options.compact ? 0 : 2,
    notation: options.compact ? "compact" : "standard",
    signDisplay: options.sign ? "exceptZero" : "auto",
  });
  return formatter.format(value);
}

/** Format a percentage that is already expressed in percent (e.g. 11.1). */
export function formatPct(value: number, digits = 1): string {
  return `${value.toFixed(digits)}%`;
}

export function toMinor(amount: string | number): number {
  return Math.round(Number(amount) * 100);
}

export function toMajor(minor: number): number {
  return minor / 100;
}
