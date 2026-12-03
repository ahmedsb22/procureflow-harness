import { Badge } from "./ui";
import {
  approvalStatus,
  invoiceStatus,
  matchStatus,
  type Tone,
} from "@/lib/format";

export function InvoiceStatusBadge({ status }: { status: string }) {
  const meta = invoiceStatus(status);
  return (
    <Badge tone={meta.tone} dot>
      {meta.label}
    </Badge>
  );
}

export function MatchBadge({ status }: { status?: string | null }) {
  if (!status) return <Badge tone="slate">Not evaluated</Badge>;
  const meta = matchStatus(status);
  return (
    <Badge tone={meta.tone} dot>
      {meta.label}
    </Badge>
  );
}

export function ApprovalBadge({ status }: { status: string }) {
  const meta = approvalStatus(status);
  return (
    <Badge tone={meta.tone} dot>
      {meta.label}
    </Badge>
  );
}

export function OutcomeBadge({ outcome }: { outcome: string }) {
  const tone: Tone =
    outcome === "ALLOW" ? "emerald" : outcome === "REQUIRE_APPROVAL" ? "amber" : "rose";
  const label =
    outcome === "ALLOW"
      ? "Straight-through"
      : outcome === "REQUIRE_APPROVAL"
        ? "Human gate"
        : "Blocked";
  return <Badge tone={tone}>{label}</Badge>;
}
