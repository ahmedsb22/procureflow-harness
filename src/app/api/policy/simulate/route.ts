import { NextResponse } from "next/server";
import { z } from "zod";
import { simulatePolicy } from "@/application/policy-sim";
import { getDb } from "@/infrastructure/db";
import { backendEnabled, proxyToBackend } from "@/infrastructure/backend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ invoiceId: z.string().min(1) });

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invoiceId is required" }, { status: 422 });
  }

  if (backendEnabled()) {
    return proxyToBackend("/api/v1/policies/simulate", {
      method: "POST",
      body: { invoice_id: parsed.data.invoiceId },
    });
  }

  const simulation = simulatePolicy(await getDb(), parsed.data.invoiceId);
  if ("error" in simulation) {
    return NextResponse.json({ error: simulation.error }, { status: 404 });
  }

  return NextResponse.json(simulation);
}
