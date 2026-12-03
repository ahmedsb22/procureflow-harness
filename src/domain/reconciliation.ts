import type {
  Currency,
  LineMatchStatus,
  MatchResult,
  MatchStatus,
  ReconcileLineResult,
} from "./model";

/**
 * Deterministic three-way matching engine.
 *
 * The LLM never calculates money. This module is the only place where
 * quantity/price variance is derived, and it is covered by unit and
 * property-style fixtures (`tests/reconciliation.test.ts`).
 *
 * Formulas (per line):
 *   accepted  = min(ordered, received)
 *   expected  = accepted × PO unit price
 *   invoiced  = invoiced qty × invoice unit price
 *   price Δ%  = |invoice price − PO price| / PO price × 100
 *   qty Δ     = invoiced qty − accepted qty
 */

export interface ReconcileInputLine {
  poLineId: string;
  sku: string;
  description: string;
  poQuantity: number;
  receivedQuantity: number;
  invoicedQuantity: number;
  poUnitPriceMinor: number;
  invoiceUnitPriceMinor: number;
}

export interface ReconcileInput {
  currency: Currency;
  poCurrency: Currency;
  tolerancePct: number;
  lines: ReconcileInputLine[];
}

function classify(priceMismatch: boolean, quantityMismatch: boolean): LineMatchStatus {
  if (priceMismatch && quantityMismatch) return "PRICE_AND_QUANTITY_VARIANCE";
  if (priceMismatch) return "PRICE_VARIANCE";
  if (quantityMismatch) return "QUANTITY_VARIANCE";
  return "MATCHED";
}

function rollUp(statuses: LineMatchStatus[]): MatchStatus {
  if (statuses.includes("INVALID")) return "INVALID";
  if (statuses.includes("PRICE_AND_QUANTITY_VARIANCE")) {
    return "PRICE_AND_QUANTITY_VARIANCE";
  }
  if (statuses.includes("PRICE_VARIANCE") && statuses.includes("QUANTITY_VARIANCE")) {
    return "PRICE_AND_QUANTITY_VARIANCE";
  }
  if (statuses.includes("PRICE_VARIANCE")) return "PRICE_VARIANCE";
  if (statuses.includes("QUANTITY_VARIANCE")) return "QUANTITY_VARIANCE";
  return "MATCHED";
}

export function reconcile(input: ReconcileInput): MatchResult {
  const blockers: string[] = [];
  const currencyMismatch = input.currency !== input.poCurrency;

  if (currencyMismatch) {
    blockers.push("CURRENCY_MISMATCH");
  }

  const lines: ReconcileLineResult[] = input.lines.map((line) => {
    const invalid =
      line.poQuantity <= 0 ||
      line.invoicedQuantity <= 0 ||
      line.poUnitPriceMinor <= 0 ||
      line.invoiceUnitPriceMinor <= 0;

    const acceptedQuantity = Math.max(
      0,
      Math.min(line.poQuantity, line.receivedQuantity),
    );
    const expectedMinor = acceptedQuantity * line.poUnitPriceMinor;
    const invoicedMinor = line.invoicedQuantity * line.invoiceUnitPriceMinor;
    const priceVariancePct =
      line.poUnitPriceMinor > 0
        ? ((line.invoiceUnitPriceMinor - line.poUnitPriceMinor) /
            line.poUnitPriceMinor) *
          100
        : 0;
    const quantityVariance = line.invoicedQuantity - acceptedQuantity;

    if (invalid) {
      return {
        poLineId: line.poLineId,
        sku: line.sku,
        description: line.description,
        poQuantity: line.poQuantity,
        receivedQuantity: line.receivedQuantity,
        acceptedQuantity,
        invoicedQuantity: line.invoicedQuantity,
        poUnitPriceMinor: line.poUnitPriceMinor,
        invoiceUnitPriceMinor: line.invoiceUnitPriceMinor,
        expectedMinor,
        invoicedMinor,
        priceVariancePct: Number(priceVariancePct.toFixed(2)),
        quantityVariance,
        status: "INVALID" as LineMatchStatus,
      };
    }

    const priceMismatch =
      Math.abs(priceVariancePct) > input.tolerancePct + Number.EPSILON;
    const quantityMismatch = quantityVariance !== 0;
    if (quantityVariance > 0) {
      blockers.push(`OVER_RECEIPT:${line.sku}`);
    }

    return {
      poLineId: line.poLineId,
      sku: line.sku,
      description: line.description,
      poQuantity: line.poQuantity,
      receivedQuantity: line.receivedQuantity,
      acceptedQuantity,
      invoicedQuantity: line.invoicedQuantity,
      poUnitPriceMinor: line.poUnitPriceMinor,
      invoiceUnitPriceMinor: line.invoiceUnitPriceMinor,
      expectedMinor,
      invoicedMinor,
      priceVariancePct: Number(priceVariancePct.toFixed(4)),
      quantityVariance,
      status: classify(priceMismatch, quantityMismatch),
    };
  });

  const expectedTotalMinor = lines.reduce((sum, line) => sum + line.expectedMinor, 0);
  const invoiceTotalMinor = lines.reduce((sum, line) => sum + line.invoicedMinor, 0);
  const quantityVarianceTotal = lines.reduce(
    (sum, line) => sum + line.quantityVariance,
    0,
  );
  const maxPriceVariancePct = lines.reduce(
    (max, line) => Math.max(max, Math.abs(line.priceVariancePct)),
    0,
  );

  const status = currencyMismatch
    ? "INVALID"
    : rollUp(lines.map((line) => line.status));

  return {
    status,
    currency: input.currency,
    poCurrency: input.poCurrency,
    lines,
    expectedTotalMinor,
    invoiceTotalMinor,
    exposureMinor: invoiceTotalMinor - expectedTotalMinor,
    maxPriceVariancePct: Number(maxPriceVariancePct.toFixed(4)),
    quantityVarianceTotal,
    tolerancePct: input.tolerancePct,
    withinTolerance:
      status === "MATCHED" &&
      maxPriceVariancePct <= input.tolerancePct + Number.EPSILON &&
      quantityVarianceTotal === 0,
    blockers: Array.from(new Set(blockers)),
  };
}
