"use client";

import { FilePlus2, Loader2, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { formatMoney } from "@/domain/money";
import type { Currency } from "@/domain/model";

export interface IntakePoOption {
  id: string;
  number: string;
  supplierId: string;
  supplierName: string;
  currency: Currency;
  lines: {
    id: string;
    sku: string;
    description: string;
    quantity: number;
    unitPriceMinor: number;
    receivedQuantity: number;
  }[];
}

interface RowState {
  quantity: string;
  price: string;
}

function defaultsFor(option: IntakePoOption | undefined): Record<string, RowState> {
  if (!option) return {};
  return Object.fromEntries(
    option.lines.map((line) => [
      line.id,
      { quantity: String(line.quantity), price: (line.unitPriceMinor / 100).toFixed(2) },
    ]),
  );
}

export function InvoiceIntake({ options }: { options: IntakePoOption[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [poId, setPoId] = useState(options[0]?.id ?? "");
  const [number, setNumber] = useState("");
  const [source, setSource] = useState<"EMAIL" | "EDI" | "PORTAL" | "MANUAL">("EMAIL");
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected = useMemo(
    () => options.find((option) => option.id === poId),
    [options, poId],
  );

  function launch() {
    const first = options[0];
    setPoId(first?.id ?? "");
    setRows(defaultsFor(first));
    setNumber(`INV-2026-${Math.floor(1000 + Math.random() * 9000)}`);
    setSource("EMAIL");
    setError(null);
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, submitting]);

  const netMinor = useMemo(() => {
    if (!selected) return 0;
    return selected.lines.reduce((sum, line) => {
      const row = rows[line.id];
      const quantity = Number.parseInt(row?.quantity ?? "0", 10);
      const price = Number.parseFloat(row?.price ?? "0");
      if (!Number.isFinite(quantity) || !Number.isFinite(price)) return sum;
      return sum + quantity * Math.round(price * 100);
    }, 0);
  }, [rows, selected]);

  const currency = selected?.currency ?? "EUR";

  async function submit() {
    if (!selected || submitting) return;
    setError(null);

    const lines = selected.lines.map((line) => {
      const row = rows[line.id];
      return {
        poLineId: line.id,
        quantity: Number.parseInt(row?.quantity ?? "", 10),
        unitPriceMinor: Math.round(Number.parseFloat(row?.price ?? "") * 100),
      };
    });

    if (!number.trim() || number.trim().length < 3) {
      setError("Enter an invoice number of at least 3 characters.");
      return;
    }
    if (lines.some((line) => !Number.isInteger(line.quantity) || line.quantity <= 0)) {
      setError("Every line needs a positive integer quantity.");
      return;
    }
    if (lines.some((line) => !Number.isInteger(line.unitPriceMinor) || line.unitPriceMinor <= 0)) {
      setError("Every line needs a positive unit price.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: selected.supplierId,
          poId: selected.id,
          number: number.trim(),
          source,
          taxRatePct: 19,
          lines,
        }),
      });
      const payload = (await response.json()) as { invoiceId?: string; error?: string };
      if (!response.ok || !payload.invoiceId) {
        setError(payload.error ?? "The invoice could not be ingested.");
        return;
      }
      setOpen(false);
      router.push(`/invoices/${payload.invoiceId}`);
      router.refresh();
    } catch {
      setError("Network error — the invoice was not ingested.");
    } finally {
      setSubmitting(false);
    }
  }

  if (options.length === 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={launch}
        className="focus-ring inline-flex items-center gap-2 rounded-lg border border-accent/30 bg-accent/15 px-3 py-1.5 text-[12px] font-semibold text-accent transition-colors hover:bg-accent/20"
      >
        <Plus size={14} />
        Ingest invoice
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-sm md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Ingest supplier invoice"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !submitting) setOpen(false);
          }}
        >
          <div className="my-4 w-full max-w-2xl animate-fade-up rounded-xl border border-line bg-panel shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg border border-accent/25 bg-accent/10 text-accent">
                  <FilePlus2 size={16} />
                </span>
                <div>
                  <h2 className="text-[14px] font-semibold tracking-tight text-ink">
                    Ingest supplier invoice
                  </h2>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">
                    Values are treated as untrusted document data. The agent pipeline
                    re-derives totals and routes through policy.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !submitting && setOpen(false)}
                className="focus-ring rounded-md p-1 text-subtle transition-colors hover:bg-raised hover:text-ink"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-4 px-5 py-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="label">Purchase order</span>
                  <select
                    value={poId}
                    onChange={(event) => {
                      const next = options.find((option) => option.id === event.target.value);
                      setPoId(event.target.value);
                      setRows(defaultsFor(next));
                    }}
                    className="focus-ring mt-1.5 w-full rounded-lg border border-line bg-bg/60 px-3 py-2 text-[12px] text-ink"
                  >
                    {options.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.number} · {option.supplierName}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="label">Invoice number</span>
                  <input
                    value={number}
                    onChange={(event) => setNumber(event.target.value)}
                    className="focus-ring mono mt-1.5 w-full rounded-lg border border-line bg-bg/60 px-3 py-2 text-[12px] text-ink"
                    placeholder="INV-2026-0001"
                  />
                </label>
                <label className="block">
                  <span className="label">Channel</span>
                  <select
                    value={source}
                    onChange={(event) =>
                      setSource(event.target.value as typeof source)
                    }
                    className="focus-ring mt-1.5 w-full rounded-lg border border-line bg-bg/60 px-3 py-2 text-[12px] text-ink"
                  >
                    <option value="EMAIL">Email attachment</option>
                    <option value="EDI">EDI 810</option>
                    <option value="PORTAL">Supplier portal</option>
                    <option value="MANUAL">Manual entry</option>
                  </select>
                </label>
                <div className="rounded-lg border border-line bg-bg/40 px-3 py-2">
                  <p className="label">Supplier</p>
                  <p className="mt-1 truncate text-[12px] text-ink">
                    {selected?.supplierName}
                  </p>
                </div>
              </div>

              <div className="overflow-hidden rounded-lg border border-line">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-line bg-raised/60">
                      <th className="table-head px-3 py-2">Line</th>
                      <th className="table-head px-3 py-2 text-right">PO qty</th>
                      <th className="table-head px-3 py-2 text-right">Received</th>
                      <th className="table-head px-3 py-2 text-right">Inv. qty</th>
                      <th className="table-head px-3 py-2 text-right">Unit price</th>
                      <th className="table-head px-3 py-2 text-right">Line net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selected?.lines.map((line) => {
                      const row = rows[line.id];
                      const quantity = Number.parseInt(row?.quantity ?? "0", 10);
                      const price = Number.parseFloat(row?.price ?? "0");
                      const lineNet =
                        Number.isFinite(quantity) && Number.isFinite(price)
                          ? quantity * Math.round(price * 100)
                          : 0;
                      return (
                        <tr key={line.id} className="border-b border-line-soft last:border-0">
                          <td className="px-3 py-2">
                            <p className="mono text-[11px] text-ink">{line.sku}</p>
                            <p className="max-w-[150px] truncate text-[10px] text-subtle">
                              {line.description}
                            </p>
                          </td>
                          <td className="num px-3 py-2 text-right text-[11px] text-muted">
                            {line.quantity}
                          </td>
                          <td className="num px-3 py-2 text-right text-[11px] text-muted">
                            {line.receivedQuantity}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <input
                              value={row?.quantity ?? ""}
                              onChange={(event) =>
                                setRows((current) => ({
                                  ...current,
                                  [line.id]: { ...current[line.id]!, quantity: event.target.value },
                                }))
                              }
                              inputMode="numeric"
                              className="focus-ring num w-16 rounded-md border border-line bg-bg/60 px-2 py-1 text-right text-[11px] text-ink"
                            />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <input
                              value={row?.price ?? ""}
                              onChange={(event) =>
                                setRows((current) => ({
                                  ...current,
                                  [line.id]: { ...current[line.id]!, price: event.target.value },
                                }))
                              }
                              inputMode="decimal"
                              className="focus-ring num w-20 rounded-md border border-line bg-bg/60 px-2 py-1 text-right text-[11px] text-ink"
                            />
                          </td>
                          <td className="num px-3 py-2 text-right text-[11px] text-ink">
                            {formatMoney(lineNet, currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-line bg-bg/40 px-3 py-3">
                <div className="text-[10.5px] leading-relaxed text-subtle">
                  <p>Net {formatMoney(netMinor, currency)} · VAT 19% calculated on ingest.</p>
                  <p className="mt-0.5">
                    Change a quantity or price above the accepted receipt to generate a
                    real variance and HITL gate.
                  </p>
                </div>
                <div className="text-right">
                  <p className="label">Gross total</p>
                  <p className="num mt-1 text-[17px] font-semibold text-ink">
                    {formatMoney(netMinor + Math.round(netMinor * 0.19), currency)}
                  </p>
                </div>
              </div>

              {error ? (
                <p className="rounded-lg border border-rose/25 bg-rose/10 px-3 py-2 text-[11.5px] leading-relaxed text-rose">
                  {error}
                </p>
              ) : null}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3.5">
              <p className="hidden text-[10px] text-subtle sm:block">
                Deterministic totals · policy evaluated server-side
              </p>
              <div className="flex w-full gap-2 sm:w-auto">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  disabled={submitting}
                  className="focus-ring flex-1 rounded-lg border border-line bg-raised px-3 py-2 text-[12px] text-muted transition-colors hover:text-ink disabled:opacity-60 sm:flex-none"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={submit}
                  disabled={submitting}
                  className="focus-ring inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-accent/30 bg-accent/15 px-4 py-2 text-[12px] font-semibold text-accent transition-colors hover:bg-accent/20 disabled:opacity-60 sm:flex-none"
                >
                  {submitting ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                  {submitting ? "Running pipeline…" : "Ingest & run agents"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
