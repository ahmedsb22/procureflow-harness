import { NextResponse } from "next/server";
import { verifyAuditChain } from "@/domain/audit";
import { getDb } from "@/infrastructure/db";
import { backendEnabled, proxyToBackend } from "@/infrastructure/backend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (backendEnabled()) {
    return proxyToBackend("/api/v1/audit/verify", { method: "POST" });
  }
  const db = await getDb();
  const verification = verifyAuditChain(db.auditEvents);
  return NextResponse.json({
    ...verification,
    totalEvents: db.auditEvents.length,
    headHash: db.auditEvents.at(-1)?.hash ?? null,
    verifiedAt: new Date().toISOString(),
  });
}
