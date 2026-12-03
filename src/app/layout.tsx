import type { Metadata } from "next";
import { Sidebar } from "@/components/sidebar";
import { Topbar } from "@/components/topbar";
import { getDb } from "@/infrastructure/db";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ProcureFlow Harness — Governed Procurement & Order-to-Cash",
  description:
    "An enterprise-grade agent harness for financially deterministic Procure-to-Pay and Order-to-Cash operations: policy-as-code guardrails, human approval gates, hash-chained audit receipts and a self-verifying engineering pipeline.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const db = await getDb();
  const pendingApprovals = db.approvals.filter(
    (approval) => approval.status === "PENDING",
  ).length;
  const policyVersion =
    db.policies.find((policy) => policy.status === "ACTIVE")?.version ?? "—";

  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-raised focus:px-3 focus:py-2 focus:text-sm"
        >
          Skip to content
        </a>
        <div className="flex min-h-screen">
          <Sidebar
            pendingApprovals={pendingApprovals}
            tenantName={db.tenant.name}
            policyVersion={policyVersion}
            userName={db.tenant.demoUser.name}
            userRole="Finance manager"
          />
          <div className="min-w-0 flex-1">
            <Topbar
              pendingApprovals={pendingApprovals}
              policyVersion={policyVersion}
              userName={db.tenant.demoUser.name}
              tenantName={db.tenant.name}
            />
            <main
              id="main"
              className="mx-auto w-full max-w-[1480px] animate-fade-up px-4 pb-20 pt-6 md:px-7 md:pt-8 lg:px-9"
            >
              {children}
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
