import { NextResponse } from "next/server";
import { z } from "zod";
import { ingestInvoice } from "@/application/ingest";
import { getDb, mutate } from "@/infrastructure/db";
import { backendEnabled, proxyToBackend, toBackendIngest } from "@/infrastructure/backend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const lineSchema = z.object({
  poLineId: z.string().min(1),
  quantity: z.number().int().positive().max(1_000_000),
  unitPriceMinor: z.number().int().positive().max(1_000_000_000),
});

const ingestSchema = z.object({
  supplierId: z.string().min(1),
  poId: z.string().min(1),
  number: z.string().min(3).max(64),
  taxRatePct: z.number().min(0).max(30).optional(),
  source: z.enum(["EMAIL", "EDI", "PORTAL", "MANUAL"]).optional(),
  lines: z.array(lineSchema).min(1).max(100),
});

export async function GET() {
  if (backendEnabled()) {
    return proxyToBackend("/api/v1/invoices", { method: "GET" });
  }
  const db = await getDb();
  return NextResponse.json({
    invoices: db.invoices.map((invoice) => ({
      id: invoice.id,
      number: invoice.number,
      supplierId: invoice.supplierId,
      status: invoice.status,
      totalMinor: invoice.totalMinor,
      currency: invoice.currency,
      matchStatus: invoice.match?.status ?? null,
      receivedAt: invoice.receivedAt,
    })),
  });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }

  const parsed = ingestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Request failed schema validation",
        code: "VALIDATION_ERROR",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 422 },
    );
  }

  if (backendEnabled()) {
    return proxyToBackend("/api/v1/invoices", {
      method: "POST",
      body: toBackendIngest(parsed.data),
    });
  }

  const outcome = mutate((db) => {
    const result = ingestInvoice(db, parsed.data);
    if (!result.ok) return { result, approvalId: undefined as string | undefined };
    const approvalId = db.approvals.find(
      (approval) =>
        approval.invoiceId === result.invoice.id && approval.status === "PENDING",
    )?.id;
    return { result, approvalId };
  });

  if (!outcome.result.ok) {
    return NextResponse.json(
      { error: outcome.result.error, code: outcome.result.code },
      { status: outcome.result.status },
    );
  }

  return NextResponse.json(
    {
      invoiceId: outcome.result.invoice.id,
      invoiceNumber: outcome.result.invoice.number,
      status: outcome.result.invoice.status,
      matchStatus: outcome.result.invoice.match?.status ?? null,
      policyOutcome: outcome.result.invoice.policy?.outcome ?? null,
      runStatus: outcome.result.run.status,
      approvalId: outcome.approvalId ?? null,
    },
    { status: 201 },
  );
}
