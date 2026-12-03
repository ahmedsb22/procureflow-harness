import { describe, expect, it } from "vitest";
import { reconcile, type ReconcileInput } from "@/domain/reconciliation";

const exact: ReconcileInput = {
  currency: "EUR",
  poCurrency: "EUR",
  tolerancePct: 2,
  lines: [
    {
      poLineId: "pol_ax",
      sku: "AX-90",
      description: "CNC bracket",
      poQuantity: 500,
      receivedQuantity: 500,
      invoicedQuantity: 500,
      poUnitPriceMinor: 1800,
      invoiceUnitPriceMinor: 1800,
    },
  ],
};

const flagship: ReconcileInput = {
  currency: "EUR",
  poCurrency: "EUR",
  tolerancePct: 2,
  lines: [
    {
      poLineId: "pol_220",
      sku: "HX-220",
      description: "Aluminium housing",
      poQuantity: 200,
      receivedQuantity: 180,
      invoicedQuantity: 200,
      poUnitPriceMinor: 4500,
      invoiceUnitPriceMinor: 5000,
    },
    {
      poLineId: "pol_sk",
      sku: "HX-SK",
      description: "Seal kit",
      poQuantity: 250,
      receivedQuantity: 250,
      invoicedQuantity: 250,
      poUnitPriceMinor: 1200,
      invoiceUnitPriceMinor: 1000,
    },
  ],
};

describe("deterministic three-way matching", () => {
  it("exact_three_way_match — expected value is accepted quantity × PO price", () => {
    const result = reconcile(exact);
    expect(result.status).toBe("MATCHED");
    expect(result.expectedTotalMinor).toBe(900_000);
    expect(result.invoiceTotalMinor).toBe(900_000);
    expect(result.exposureMinor).toBe(0);
    expect(result.withinTolerance).toBe(true);
    expect(result.blockers).toHaveLength(0);
  });

  it("price_variance_escalation — flagship invoice exposes price and quantity drift", () => {
    const result = reconcile(flagship);
    expect(result.status).toBe("PRICE_AND_QUANTITY_VARIANCE");
    expect(result.expectedTotalMinor).toBe(1_110_000);
    expect(result.invoiceTotalMinor).toBe(1_250_000);
    expect(result.exposureMinor).toBe(140_000);
    expect(result.maxPriceVariancePct).toBeCloseTo(16.6667, 3);
    expect(result.quantityVarianceTotal).toBe(20);
    expect(result.withinTolerance).toBe(false);

    const housing = result.lines[0]!;
    expect(housing.acceptedQuantity).toBe(180);
    expect(housing.expectedMinor).toBe(810_000);
    expect(housing.invoicedMinor).toBe(1_000_000);
    expect(housing.priceVariancePct).toBeCloseTo(11.1111, 3);
    expect(housing.quantityVariance).toBe(20);
    expect(housing.status).toBe("PRICE_AND_QUANTITY_VARIANCE");
  });

  it("over_receipt_blocked — invoicing more than received is a quantity variance", () => {
    const result = reconcile({
      ...exact,
      lines: [{ ...exact.lines[0]!, invoicedQuantity: 520 }],
    });
    expect(result.status).toBe("QUANTITY_VARIANCE");
    expect(result.blockers).toContain("OVER_RECEIPT:AX-90");
    expect(result.withinTolerance).toBe(false);
    expect(result.exposureMinor).toBe(36_000);
  });

  it("partial delivery is a clean match when invoiced equals accepted", () => {
    const result = reconcile({
      ...exact,
      lines: [
        {
          ...exact.lines[0]!,
          poQuantity: 100,
          receivedQuantity: 60,
          invoicedQuantity: 60,
        },
      ],
    });
    expect(result.status).toBe("MATCHED");
    expect(result.expectedTotalMinor).toBe(108_000);
    expect(result.withinTolerance).toBe(true);
  });

  it("price drift within tolerance still matches", () => {
    const result = reconcile({
      ...exact,
      lines: [{ ...exact.lines[0]!, invoiceUnitPriceMinor: 1830 }],
    });
    expect(result.maxPriceVariancePct).toBeCloseTo(1.6667, 3);
    expect(result.status).toBe("MATCHED");
    expect(result.withinTolerance).toBe(true);
    expect(result.exposureMinor).toBe(15_000);
  });

  it("currency mismatch is never a valid match", () => {
    const result = reconcile({ ...exact, currency: "USD" });
    expect(result.status).toBe("INVALID");
    expect(result.blockers).toContain("CURRENCY_MISMATCH");
  });

  it("reconciliation is fully reproducible for identical inputs", () => {
    expect(reconcile(flagship)).toEqual(reconcile(flagship));
  });
});
