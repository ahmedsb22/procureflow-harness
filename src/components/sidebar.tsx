"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BadgeCheck,
  Bot,
  GitBranch,
  LayoutDashboard,
  ReceiptText,
  ScrollText,
  ShieldCheck,
  ShoppingCart,
  Wrench,
} from "lucide-react";
import { BrandMark } from "./brand";
import { Avatar } from "./ui";

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  badge?: number;
}

const groups: { label: string; items: NavItem[] }[] = [
  {
    label: "Operations",
    items: [
      { href: "/", label: "Executive overview", icon: LayoutDashboard },
      { href: "/procurement", label: "Procurement", icon: ShoppingCart },
      { href: "/invoices", label: "Invoice workspace", icon: ReceiptText },
      { href: "/approvals", label: "Approval center", icon: BadgeCheck },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { href: "/agents", label: "Agent control", icon: Bot },
      { href: "/policies", label: "Policy registry", icon: ShieldCheck },
      { href: "/audit", label: "Audit explorer", icon: ScrollText },
    ],
  },
  {
    label: "Engineering",
    items: [{ href: "/harness", label: "Dev harness", icon: Wrench }],
  },
];

export function Sidebar({
  pendingApprovals,
  tenantName,
  policyVersion,
  userName,
  userRole,
}: {
  pendingApprovals: number;
  tenantName: string;
  policyVersion: string;
  userName: string;
  userRole: string;
}) {
  const pathname = usePathname();

  return (
    <aside className="sticky top-0 hidden h-screen w-[244px] shrink-0 flex-col border-r border-line bg-panel/50 backdrop-blur lg:flex">
      <div className="flex h-16 items-center gap-2.5 border-b border-line-soft px-5">
        <BrandMark size={30} />
        <div className="leading-tight">
          <p className="text-[13.5px] font-semibold tracking-tight text-ink">ProcureFlow</p>
          <p className="text-[9px] font-medium uppercase tracking-[0.2em] text-subtle">
            Agent harness
          </p>
        </div>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        {groups.map((group) => (
          <div key={group.label}>
            <p className="px-2 pb-2 text-[9.5px] font-semibold uppercase tracking-[0.18em] text-subtle/80">
              {group.label}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active =
                  pathname === item.href ||
                  (item.href !== "/" && pathname.startsWith(item.href));
                const Icon = item.icon;
                const badge = item.href === "/approvals" ? pendingApprovals : undefined;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={clsx(
                        "focus-ring group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12.5px] transition-colors",
                        active
                          ? "border border-line bg-raised text-ink shadow-[0_1px_0_0_rgba(255,255,255,0.02)_inset]"
                          : "border border-transparent text-muted hover:bg-raised/60 hover:text-ink",
                      )}
                    >
                      {active ? (
                        <span className="absolute -left-3 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-r-full bg-accent" />
                      ) : null}
                      <Icon
                        size={15}
                        strokeWidth={1.9}
                        className={active ? "text-accent" : "text-subtle group-hover:text-muted"}
                      />
                      <span className="flex-1 truncate">{item.label}</span>
                      {badge ? (
                        <span className="num rounded-full border border-amber/25 bg-amber/10 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber">
                          {badge}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-line-soft p-3">
        <div className="rounded-lg border border-line bg-raised/60 p-3">
          <div className="flex items-center justify-between">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-subtle">
              Sandbox · EU-West
            </p>
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-pulse-soft rounded-full bg-accent" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-accent" />
            </span>
          </div>
          <p className="mt-1.5 truncate text-[12px] font-medium text-ink">{tenantName}</p>
          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line-soft pt-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <Avatar name={userName} size="sm" />
              <div className="min-w-0 leading-tight">
                <p className="truncate text-[10.5px] font-medium text-ink">{userName}</p>
                <p className="truncate text-[9px] text-subtle">{userRole}</p>
              </div>
            </div>
            <span className="mono shrink-0 text-[9px] text-subtle">v{policyVersion}</span>
          </div>
        </div>
        <p className="mt-2 flex items-center gap-1 px-1 text-[9.5px] text-subtle/70">
          <GitBranch size={10} />
          procureflow-harness · MIT
        </p>
      </div>
    </aside>
  );
}

export function MobileNav({ pendingApprovals }: { pendingApprovals: number }) {
  const pathname = usePathname();
  const items = groups.flatMap((group) => group.items);
  return (
    <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-line-soft px-3 py-2 lg:hidden">
      {items.map((item) => {
        const active =
          pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={clsx(
              "flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px]",
              active ? "bg-raised text-ink" : "text-muted",
            )}
          >
            <Icon size={13} className={active ? "text-accent" : "text-subtle"} />
            {item.label}
            {item.href === "/approvals" && pendingApprovals > 0 ? (
              <span className="text-[9px] text-amber">{pendingApprovals}</span>
            ) : null}
          </Link>
        );
      })}
    </div>
  );
}
