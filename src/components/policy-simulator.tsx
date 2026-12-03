"use client";

import { FlaskConical, Loader2 } from "lucide-react";
import { useState } from "react";
import { formatMoney } from "@/domain/money";
import type { Currency } from "@/domain/model";

interface Simulation {
  invoiceNumber: string;
  match: {
    status: string;
    expectedTotalMinor: number;
    invoiceTotalMinor: number;
    exposureMinor: number;
  };
  decision: {
    outcome: "ALLOW" | "REQUIRE_APPROVAL" | "DENY";
    summary: string;
    reasonCodes: string[];
    requiredRoles: string[];
    policyVersion: string;
    checks: { name: string; status: "PASS" | "WARN" | "FAIL"; detail: string }[];
  };
}

export function PolicySimulator({
  invoices,
}: {
  invoices: { id: string; number: string; supplierName: string; currency: Currency }[];
}) {
  const [invoiceId, setInvoiceId] = useState(invoices[0]?.id ?? "");
  const [result, setResult] = useState<Simulation | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    if (!invoiceId || working) return;
    setWorking(true);
    setError(null);
    try {
      const response = await fetch("/api/policy/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId }),
      });
      const payload = (await response.json()) as Simulation & { error?: string };
      if (!response.ok) {
        setError(payload.error ?? "Simulation failed.");
        return;
      }
      setResult(payload);
    } catch {
      setError("Network error — simulation did not run.");
    } finally {
      setWorking(false);
    }
  }

  const currency =
    invoices.find((invoice) => invoice.id === invoiceId)?.currency ?? "EUR";

  return (
    <div className="px-5 py-4">
      <label className="block">
        <span className="label">Case to evaluate</span>
        <select
          value={invoiceId}
          onChange={(event) => setInvoiceId(event.target.value)}
          className="focus-ring mt-1.5 w-full rounded-lg border border-line bg-bg/60 px-3 py-2 text-[11.5px] text-ink"
        >
          {invoices.map((invoice) => (
            <option key={invoice.id} value={invoice.id}>
              {invoice.number} · {invoice.supplierName}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={run}
        disabled={working || !invoiceId}
        className="focus-ring mt-2.5 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-violet/30 bg-violet/10 px-3 py-2 text-[11.5px] font-medium text-violet transition-colors hover:bg-violet/15 disabled:opacity-60"
      >
        {working ? <Loader2 size={13} className="animate-spin" /> : <FlaskConical size={13} />}
        {working ? "Evaluating…" : "Simulate decision (read-only)"}
      </button>

      {error ? (
        <p className="mt-3 rounded-lg border border-rose/25 bg-rose/10 px-3 py-2 text-[10.5px] text-rose">
          {error}
        </p>
      ) : null}

      {result ? (
        <div className="mt-4 space-y-3 border-t border-line-soft pt-3">
          <div className="flex items-center justify-between gap-2">
            <span
              className={
                result.decision.outcome === "ALLOW"
                  ? "rounded-full border border-accent/25 bg-accent/10 px-2 py-0.5 text-[9.5px] font-semibold text-accent"
                  : result.decision.outcome === "REQUIRE_APPROVAL"
                    ? "rounded-full border border-amber/25 bg-amber/10 px-2 py-0.5 text-[9.5px] font-semibold text-amber"
                    : "rounded-full border border-rose/25 bg-rose/10 px-2 py-0.5 text-[9.5px] font-semibold text-rose"
              }
            >
              {result.decision.outcome.replaceAll("_", " ")}
            </span>
            <span className="mono text-[9px] text-subtle">
              policy {result.decision.policyVersion}
            </span>
          </div>
          <p className="text-[10.5px] leading-relaxed text-muted">{result.decision.summary}</p>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-md border border-line bg-bg/50 px-2.5 py-2">
              <p className="text-[8.5px] uppercase tracking-wider text-subtle">Accepted value</p>
              <p className="num mt-0.5 text-[11px] text-ink">
                {formatMoney(result.match.expectedTotalMinor, currency)}
              </p>
            </div>
            <div className="rounded-md border border-line bg-bg/50 px-2.5 py-2">
              <p className="text-[8.5px] uppercase tracking-wider text-subtle">Invoiced net</p>
              <p className="num mt-0.5 text-[11px] text-ink">
                {formatMoney(result.match.invoiceTotalMinor, currency)}
              </p>
            </div>
          </div>
          <ul className="space-y-1">
            {result.decision.checks.map((check) => (
              <li
                key={check.name}
                className="flex items-start gap-1.5 text-[10px] leading-relaxed text-muted"
              >
                <span
                  className={
                    check.status === "PASS"
                      ? "mt-0.5 text-accent"
                      : check.status === "WARN"
                        ? "mt-0.5 text-amber"
                        : "mt-0.5 text-rose"
                  }
                >
                  {check.status === "PASS" ? "✓" : check.status === "WARN" ? "!" : "×"}
                </span>
                <span>
                  <span className="font-medium text-ink">{check.name}: </span>
                  {check.detail}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
