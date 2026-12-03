import type { MatchResult, Supplier } from "@/domain/model";
import { formatMoney, formatPct } from "@/domain/money";

/**
 * Reasoning provider boundary.
 *
 * Agents never talk to a model vendor directly. They receive a provider that
 * returns structured narratives used in the evidence packet. The reference
 * build ships a deterministic provider so the demo is reproducible and can be
 * evaluated without API keys; a production deployment registers a LiteLLM /
 * provider SDK adapter here without touching orchestration or guardrails.
 */
export interface ReasoningProvider {
  readonly name: string;
  explainMatch(input: ExplainMatchInput): string;
  recommendResolution(input: ExplainMatchInput): string;
}

export interface ExplainMatchInput {
  match: MatchResult;
  supplier: Supplier;
  tolerancePct: number;
}

export const deterministicProvider: ReasoningProvider = {
  name: "deterministic-guardrailed-v1",
  explainMatch({ match, supplier }) {
    const line = match.lines.find((entry) => entry.status !== "MATCHED");
    if (!line) {
      return `Exact three-way agreement across ${match.lines.length} line(s). ${supplier.legalName} delivered on time ${supplier.onTimeDeliveryPct}% of the last 12 months.`;
    }
    const price = formatPct(Math.abs(line.priceVariancePct), 2);
    const qty = line.quantityVariance;
    const reasons: string[] = [];
    if (line.status.includes("PRICE") || line.status === "PRICE_AND_QUANTITY_VARIANCE") {
      reasons.push(
        `unit price is ${formatMoney(line.invoiceUnitPriceMinor - line.poUnitPriceMinor, match.currency, { sign: true })} vs PO (${price})`,
      );
    }
    if (line.status.includes("QUANTITY") || line.status === "PRICE_AND_QUANTITY_VARIANCE") {
      reasons.push(
        `${Math.abs(qty)} unit${Math.abs(qty) === 1 ? "" : "s"} ${qty > 0 ? "over" : "under"} the accepted receipt`,
      );
    }
    return `Line ${line.sku} deviates: ${reasons.join(" and ")}. Deterministic engine, no model arithmetic.`;
  },
  recommendResolution({ match }) {
    if (match.status === "MATCHED") {
      return "No variance detected; route directly to settlement within policy.";
    }
    const line = match.lines.find((entry) => entry.status !== "MATCHED");
    const creditMinor = Math.max(0, match.exposureMinor);
    return [
      `Request a supplier credit note of ${formatMoney(creditMinor, match.currency)} to align with the accepted receipt.`,
      line
        ? `Alternatively reject line ${line.sku} and re-issue the invoice against accepted quantities (${line.acceptedQuantity}).`
        : "",
      "Do not release funds until the finance reviewer confirms the corrected payload hash.",
    ]
      .filter(Boolean)
      .join(" ");
  },
};
