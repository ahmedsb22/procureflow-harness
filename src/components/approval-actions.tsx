"use client";

import { Check, Loader2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function ApprovalActions({
  approvalId,
  amountLabel,
  compact = false,
}: {
  approvalId: string;
  amountLabel?: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [working, setWorking] = useState<"APPROVED" | "REJECTED" | null>(null);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function decide(decision: "APPROVED" | "REJECTED") {
    setWorking(decision);
    setError(null);
    try {
      const response = await fetch(`/api/approvals/${approvalId}/decide`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, comment: comment || undefined }),
      });
      const payload = (await response.json()) as {
        error?: string;
        paymentReference?: string | null;
      };
      if (!response.ok) {
        setError(payload.error ?? "The decision could not be recorded.");
        return;
      }
      setDone(
        decision === "APPROVED"
          ? `Approved · ${payload.paymentReference ?? "settlement released"}`
          : "Rejected · no funds released",
      );
      startTransition(() => router.refresh());
    } catch {
      setError("Network error — the decision was not recorded.");
    } finally {
      setWorking(null);
    }
  }

  if (done) {
    return (
      <div className="rounded-lg border border-accent/25 bg-accent/10 px-3 py-2.5 text-[11.5px] text-accent">
        {done}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {!compact ? (
        <label className="block">
          <span className="label">Reviewer comment</span>
          <textarea
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            rows={2}
            placeholder="Evidence considered, correction requested…"
            className="focus-ring mt-1.5 w-full resize-none rounded-lg border border-line bg-bg/60 px-3 py-2 text-[12px] text-ink placeholder:text-subtle"
          />
        </label>
      ) : null}

      {error ? (
        <p className="rounded-lg border border-rose/25 bg-rose/10 px-3 py-2 text-[11px] leading-relaxed text-rose">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => decide("APPROVED")}
          disabled={working !== null || isPending}
          className="focus-ring inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-accent/30 bg-accent/15 px-3 py-2 text-[12px] font-semibold text-accent transition-colors hover:bg-accent/20 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {working === "APPROVED" ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <Check size={13} />
          )}
          Approve {amountLabel ? <span className="num">{amountLabel}</span> : "settlement"}
        </button>
        <button
          type="button"
          onClick={() => decide("REJECTED")}
          disabled={working !== null || isPending}
          className="focus-ring inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-raised px-3 py-2 text-[12px] font-medium text-muted transition-colors hover:border-rose/30 hover:text-rose disabled:cursor-not-allowed disabled:opacity-60"
        >
          {working === "REJECTED" ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <X size={13} />
          )}
          Reject
        </button>
      </div>
      <p className="text-[10px] leading-relaxed text-subtle">
        Decision is bound to the current payload hash and recorded in the audit chain.
      </p>
    </div>
  );
}
