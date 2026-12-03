"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BadgeCheck, CalendarDays, ShieldCheck } from "lucide-react";
import { BrandMark } from "./brand";
import { MobileNav } from "./sidebar";
import { Avatar } from "./ui";

const LABELS: Record<string, string> = {
  "/": "Executive overview",
  "/procurement": "Procurement",
  "/invoices": "Invoice workspace",
  "/approvals": "Approval center",
  "/agents": "Agent control",
  "/policies": "Policy registry",
  "/audit": "Audit explorer",
  "/harness": "Engineering harness",
};

function pageLabel(pathname: string): string {
  if (LABELS[pathname]) return LABELS[pathname] as string;
  if (pathname.startsWith("/invoices/")) return "Invoice case";
  return "Operations";
}

export function Topbar({
  pendingApprovals,
  policyVersion,
  userName,
  tenantName,
}: {
  pendingApprovals: number;
  policyVersion: string;
  userName: string;
  tenantName: string;
}) {
  const pathname = usePathname();

  return (
    <div className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-xl">
      <div className="flex h-14 items-center justify-between gap-4 px-4 md:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/" className="flex items-center gap-2 lg:hidden">
            <BrandMark size={26} />
            <span className="text-[13px] font-semibold tracking-tight">ProcureFlow</span>
          </Link>
          <div className="hidden min-w-0 items-center gap-2 text-[12px] lg:flex">
            <span className="text-subtle">Operations</span>
            <span className="text-subtle/50">/</span>
            <span className="truncate font-medium text-ink">{pageLabel(pathname)}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 md:gap-3">
          {pendingApprovals > 0 ? (
            <Link
              href="/approvals"
              className="inline-flex items-center gap-1.5 rounded-md border border-amber/25 bg-amber/10 px-2 py-1 text-[10px] font-medium text-amber transition-colors hover:bg-amber/15"
            >
              <BadgeCheck size={11} />
              {pendingApprovals} pending
            </Link>
          ) : null}
          <span className="hidden items-center gap-1.5 rounded-md border border-line bg-panel px-2 py-1 text-[10px] text-muted sm:inline-flex">
            <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-accent" />
            sandbox
          </span>
          <span className="hidden items-center gap-1.5 rounded-md border border-line bg-panel px-2 py-1 text-[10px] text-muted md:inline-flex">
            <ShieldCheck size={11} className="text-accent/80" />
            <span className="mono text-[9.5px]">policy {policyVersion}</span>
          </span>
          <span className="hidden items-center gap-1.5 text-[10.5px] text-subtle xl:flex">
            <CalendarDays size={12} />
            {new Date().toLocaleDateString("en-GB", {
              day: "2-digit",
              month: "short",
              year: "numeric",
            })}
          </span>
          <div className="hidden h-5 w-px bg-line md:block" />
          <div className="hidden items-center gap-2 md:flex">
            <div className="text-right leading-tight">
              <p className="text-[10.5px] font-medium text-ink">{userName}</p>
              <p className="text-[9px] text-subtle">{tenantName}</p>
            </div>
            <Avatar name={userName} size="sm" />
          </div>
        </div>
      </div>
      <MobileNav pendingApprovals={pendingApprovals} />
    </div>
  );
}
