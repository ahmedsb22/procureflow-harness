import { NextResponse } from "next/server";

/**
 * Backend bridge.
 *
 * When `PROCUREFLOW_API_URL` points at the FastAPI service (apps/api), reads
 * come from the Python system-of-record via `/api/v1/workspace` and mutations
 * are proxied to the Python endpoints. Without the variable, the app runs on the
 * local reference store in `src/infrastructure/db.ts` with zero setup.
 */

export function backendBaseUrl(): string | null {
  const raw = process.env.PROCUREFLOW_API_URL?.trim();
  if (!raw) return null;
  return raw.replace(/\/+$/, "");
}

export function backendEnabled(): boolean {
  return backendBaseUrl() !== null;
}

export function backendHeaders(): Record<string, string> {
  const token = process.env.PROCUREFLOW_API_TOKEN?.trim();
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function backendJson<T>(path: string, init?: RequestInit): Promise<T> {
  const base = backendBaseUrl();
  if (!base) throw new Error("ProcureFlow API is not configured");
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: { ...backendHeaders(), ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`ProcureFlow API ${path} failed with ${response.status}`);
  }
  return (await response.json()) as T;
}

export async function proxyToBackend(
  path: string,
  init: { method: "GET" | "POST"; body?: unknown },
): Promise<NextResponse> {
  const base = backendBaseUrl();
  if (!base) {
    return NextResponse.json({ error: "ProcureFlow API is not configured" }, { status: 503 });
  }
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      method: init.method,
      headers: backendHeaders(),
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
  } catch {
    return NextResponse.json(
      { error: "ProcureFlow API is unreachable", code: "BACKEND_UNREACHABLE" },
      { status: 502 },
    );
  }
  const text = await response.text();
  return new NextResponse(text || "{}", {
    status: response.status,
    headers: { "Content-Type": "application/json" },
  });
}

export interface ClientIngestPayload {
  supplierId: string;
  poId: string;
  number: string;
  source?: "EMAIL" | "EDI" | "PORTAL" | "MANUAL";
  taxRatePct?: number;
  lines: { poLineId: string; quantity: number; unitPriceMinor: number }[];
}

/** Translate the browser payload into the Python request contract. */
export function toBackendIngest(body: unknown): Record<string, unknown> {
  const parsed = body as ClientIngestPayload;
  return {
    supplier_id: parsed.supplierId,
    po_id: parsed.poId,
    number: parsed.number,
    source: parsed.source ?? "MANUAL",
    tax_rate_pct: parsed.taxRatePct,
    lines: parsed.lines.map((line) => ({
      po_line_id: line.poLineId,
      quantity: line.quantity,
      unit_price_minor: line.unitPriceMinor,
    })),
  };
}
