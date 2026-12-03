import { NextResponse } from "next/server";
import { z } from "zod";
import { decideApproval } from "@/application/approvals";
import { getDb, mutate } from "@/infrastructure/db";
import { backendEnabled, proxyToBackend } from "@/infrastructure/backend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const decideSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  comment: z.string().max(500).optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }

  const parsed = decideSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid decision payload", code: "VALIDATION_ERROR" },
      { status: 422 },
    );
  }

  if (backendEnabled()) {
    return proxyToBackend(`/api/v1/approvals/${id}/decide`, {
      method: "POST",
      body: parsed.data,
    });
  }

  const db = await getDb();
  const approval = db.approvals.find((entry) => entry.id === id);
  if (!approval) {
    return NextResponse.json(
      { error: "Approval request not found", code: "APPROVAL_NOT_FOUND" },
      { status: 404 },
    );
  }

  // Identity and authorisation are resolved server-side; the client cannot
  // claim a role. The demo session intentionally holds FINANCE_MANAGER.
  const user = db.tenant.demoUser;
  const authorised = approval.requiredRoles.some((role) => user.roles.includes(role));
  if (!authorised) {
    return NextResponse.json(
      {
        error: `Your roles (${user.roles.join(", ")}) cannot authorise ${approval.requiredRoles.join(", ")}`,
        code: "FORBIDDEN",
      },
      { status: 403 },
    );
  }

  const result = mutate((store) =>
    decideApproval(store, id, {
      decision: parsed.data.decision,
      comment: parsed.data.comment,
      actor: `${user.name} <${user.email}>`,
    }),
  );

  if (!result.ok) {
    return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
  }

  return NextResponse.json({
    approvalId: result.approval.id,
    approvalStatus: result.approval.status,
    invoiceStatus: result.invoice.status,
    paymentId: result.payment?.id ?? null,
    paymentReference: result.payment?.reference ?? null,
  });
}
