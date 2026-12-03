"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { RefreshCw } from "lucide-react";

export function ResetDemo() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [working, setWorking] = useState(false);

  async function reset() {
    if (working) return;
    setWorking(true);
    try {
      const response = await fetch("/api/demo/reset", { method: "POST" });
      if (!response.ok) throw new Error("Reset failed");
      startTransition(() => router.refresh());
    } finally {
      setWorking(false);
    }
  }

  return (
    <button
      type="button"
      onClick={reset}
      disabled={working || isPending}
      className="focus-ring inline-flex items-center gap-2 rounded-lg border border-line bg-raised px-3 py-1.5 text-[12px] font-medium text-muted transition-colors hover:text-ink disabled:opacity-60"
    >
      <RefreshCw size={13} className={working || isPending ? "animate-spin" : undefined} />
      {working || isPending ? "Restoring…" : "Restore demo data"}
    </button>
  );
}
