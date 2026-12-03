"use client";

import { BadgeCheck, Loader2, ShieldAlert } from "lucide-react";
import { useState } from "react";

interface Verification {
  valid: boolean;
  checked: number;
  totalEvents: number;
  brokenAtSeq?: number;
  reason?: string;
  headHash?: string | null;
}

export function VerifyAudit() {
  const [result, setResult] = useState<Verification | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function verify() {
    setWorking(true);
    setError(null);
    try {
      const response = await fetch("/api/audit/verify", { cache: "no-store" });
      if (!response.ok) throw new Error("verification failed");
      setResult((await response.json()) as Verification);
    } catch {
      setError("Could not reach the verification service.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={verify}
        disabled={working}
        className="focus-ring inline-flex items-center gap-2 rounded-lg border border-accent/30 bg-accent/15 px-3 py-1.5 text-[12px] font-medium text-accent transition-colors hover:bg-accent/20 disabled:opacity-60"
      >
        {working ? <Loader2 size={13} className="animate-spin" /> : <BadgeCheck size={13} />}
        {working ? "Recomputing chain…" : "Verify hash chain"}
      </button>
      {error ? <p className="text-[11px] text-rose">{error}</p> : null}
      {result ? (
        <div
          className={
            result.valid
              ? "flex items-start gap-2 rounded-lg border border-accent/25 bg-accent/10 px-3 py-2.5 text-[11px] text-accent"
              : "flex items-start gap-2 rounded-lg border border-rose/25 bg-rose/10 px-3 py-2.5 text-[11px] text-rose"
          }
        >
          {result.valid ? <BadgeCheck size={14} /> : <ShieldAlert size={14} />}
          <div>
            <p className="font-medium">
              {result.valid ? "Chain intact" : `Chain broken at event #${result.brokenAtSeq}`}
            </p>
            <p className="mt-0.5 text-[10.5px] opacity-80">
              {result.valid
                ? `${result.checked} events recomputed · head ${result.headHash?.slice(0, 24)}…`
                : result.reason}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
