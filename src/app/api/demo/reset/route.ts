import { NextResponse } from "next/server";
import { resetDb } from "@/infrastructure/db";
import { backendEnabled, proxyToBackend } from "@/infrastructure/backend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  if (backendEnabled()) {
    return proxyToBackend("/api/v1/demo/reset", { method: "POST" });
  }
  const db = resetDb();
  return NextResponse.json({
    ok: true,
    invoices: db.invoices.length,
    auditEvents: db.auditEvents.length,
    seededAt: new Date().toISOString(),
  });
}
