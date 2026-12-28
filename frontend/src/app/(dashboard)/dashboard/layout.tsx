"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";

// Each nav item declares the permission required to see it (null = any logged-in user).
const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", permission: null },
  { href: "/dashboard/sales", label: "POS", permission: "sales:read" },
  { href: "/dashboard/third-party-bills", label: "Third-Party Bills", permission: "sales:read" },
  { href: "/dashboard/sales-history", label: "Sales History", permission: "sales:read" },
  { href: "/dashboard/credit", label: "Credit Sales", permission: "sales:read" },
  { href: "/dashboard/print-queue", label: "Print Queue", permission: "sales:read" },
  { href: "/dashboard/repairs", label: "Repairs", permission: "repairs:read" },
  { href: "/dashboard/inventory", label: "Inventory", permission: "inventory:read" },
  { href: "/dashboard/customers", label: "Customers", permission: "sales:read" },
  { href: "/dashboard/transfers", label: "Transfers", permission: "transfers:read" },
  { href: "/dashboard/returns", label: "Returns & Warranty", permission: "returns:read" },
  { href: "/dashboard/cash", label: "Cash", permission: "cash:read" },
  { href: "/dashboard/reports", label: "Reports", permission: "reports:read" },
  { href: "/dashboard/admin", label: "Admin", permission: "users:read" },
];

type NavGroup = {
  label: string;
  hrefs: readonly string[];
};

const NAV_GROUPS: readonly NavGroup[] = [
  {
    label: "Operations",
    hrefs: ["/dashboard", "/dashboard/sales", "/dashboard/third-party-bills", "/dashboard/repairs", "/dashboard/print-queue"],
  },
  {
    label: "Review",
    hrefs: ["/dashboard/sales-history", "/dashboard/returns", "/dashboard/credit", "/dashboard/cash"],
  },
  {
    label: "Management",
    hrefs: ["/dashboard/inventory", "/dashboard/transfers", "/dashboard/customers", "/dashboard/reports", "/dashboard/admin"],
  },
] as const;

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const { user, isLoading, logout, hasPermission } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [roleOptions, setRoleOptions] = useState<Array<{ id: string; name: string }>>([]);
  const [roleError, setRoleError] = useState("");
  const [switchingRole, setSwitchingRole] = useState(false);

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace("/login");
    }
  }, [isLoading, user, router]);

  // Close sidebar whenever route changes (mobile nav tap)
  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (user?.accountRole !== "DEVELOPER") return;
    let active = true;
    api.getRoleOptions()
      .then((roles) => { if (active) setRoleOptions(roles); })
      .catch((error: unknown) => {
        if (active) setRoleError(error instanceof Error ? error.message : "Could not load roles.");
      });
    return () => { active = false; };
  }, [user?.accountRole]);

  if (isLoading || !user) return null;

  const visibleNav = NAV_ITEMS.filter(
    (item) => item.permission === null || hasPermission(item.permission),
  );

  const handleLogout = async () => {
    await logout();
    router.push("/login");
  };

  const handleRoleChange = async (roleId: string) => {
    setSwitchingRole(true);
    setRoleError("");
    try {
      await api.setActiveRole(roleId || null);
      window.location.assign("/dashboard");
    } catch (error) {
      setRoleError(error instanceof Error ? error.message : "Could not switch roles.");
      setSwitchingRole(false);
    }
  };

  const sidebarContent = (
    <>
      <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted">POS Console</p>
      <h2 className="mt-2 text-xl font-bold">Dashboard</h2>
      <nav className="mt-5 space-y-4">
        {NAV_GROUPS.map((group) => {
          const groupItems = visibleNav.filter((item) => group.hrefs.includes(item.href));
          if (groupItems.length === 0) return null;
          return (
            <div key={group.label} className="border-t border-line/80 pt-3 first:border-t-0 first:pt-0">
              <p className="mb-2 flex items-center gap-2 px-3 text-[11px] font-bold uppercase tracking-[0.14em] text-ink">
                <span className="h-3 w-1 rounded-full bg-brand" aria-hidden="true" />
                {group.label}
              </p>
              <div className="space-y-0.5">
                {groupItems.map((item) => {
                  const isActive = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`block rounded-lg px-3 py-2 text-sm font-medium transition hover:bg-brand/10 hover:text-brand ${isActive ? "bg-brand/10 text-brand" : "text-ink"}`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="mt-auto border-t border-line pt-5">
        <p className="truncate text-sm font-medium">{user.fullName}</p>
        <p className="truncate text-xs text-muted">{user.email}</p>
        <p className="mt-0.5 text-xs capitalize text-muted">{user.role}</p>
        {user.accountRole === "DEVELOPER" && (
          <div className="mt-3">
            <label htmlFor="active-role" className="text-xs font-medium text-muted">Active role</label>
            <select
              id="active-role"
              value={api.getSession()?.activeRoleId ?? ""}
              onChange={(event) => void handleRoleChange(event.target.value)}
              disabled={switchingRole}
              className="mt-1 w-full rounded-lg border border-line bg-white px-2 py-2 text-sm"
            >
              <option value="">DEVELOPER (full access)</option>
              {roleOptions.filter((role) => role.name !== "DEVELOPER").map((role) => (
                <option key={role.id} value={role.id}>{role.name}</option>
              ))}
            </select>
            <p className="mt-1 text-xs text-muted">Changes are real and recorded under your account.</p>
            {roleError && <p role="alert" className="mt-1 text-xs text-rose-600">{roleError}</p>}
          </div>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className="mt-3 w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-rose-600 transition hover:bg-rose-50"
        >
          Sign out
        </button>
      </div>
    </>
  );

  return (
    <div className={`flex min-h-screen w-full flex-col md:grid md:h-screen md:gap-4 md:overflow-hidden md:px-6 md:py-4 ${sidebarCollapsed ? "md:grid-cols-[72px_1fr]" : "md:grid-cols-[250px_1fr]"}`}>
      {/* ── Mobile backdrop ── */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-20 bg-ink/40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* ── Sidebar ── */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-72 flex-col rounded-r-2xl border-r border-line bg-surface-elevated p-5 shadow-xl transition-[width,transform] duration-200 md:static md:flex md:h-full md:w-full md:translate-x-0 md:overflow-y-auto md:rounded-2xl md:border md:shadow-sm ${sidebarCollapsed ? "md:p-3" : "md:p-5"} ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        {sidebarCollapsed ? (
          <div className="flex h-full flex-col items-center">
            <button type="button" onClick={() => setSidebarCollapsed(false)} className="mb-4 flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-white text-sm font-bold" aria-label="Expand dashboard sidebar" title="Expand sidebar">›</button>
            <nav className="space-y-3">
              {NAV_GROUPS.map((group) => {
                const groupItems = visibleNav.filter((item) => group.hrefs.includes(item.href));
                if (groupItems.length === 0) return null;
                return (
                  <div key={group.label} className="space-y-1 border-t border-line pt-2 first:border-t-0 first:pt-0">
                    {groupItems.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        title={`${group.label}: ${item.label}`}
                        className={`flex h-9 w-9 items-center justify-center rounded-lg text-xs font-bold ${pathname === item.href ? "bg-brand/10 text-brand" : "text-muted hover:bg-brand/10 hover:text-brand"}`}
                      >
                        {item.label.slice(0, 1)}
                      </Link>
                    ))}
                  </div>
                );
              })}
            </nav>
          </div>
        ) : (
          <>
            <button type="button" onClick={() => setSidebarCollapsed(true)} className="absolute right-3 top-3 hidden h-8 w-8 items-center justify-center rounded-lg border border-line bg-white text-sm font-bold md:flex" aria-label="Collapse dashboard sidebar" title="Collapse sidebar">‹</button>
            {sidebarContent}
          </>
        )}
      </aside>

      {/* ── Main ── */}
      <div className="flex flex-1 flex-col md:h-full md:overflow-hidden md:px-0 md:py-0">
        {/* Mobile hamburger — sticky bar, only visible on small screens */}
        <div className="sticky top-0 z-10 flex items-center border-b border-line bg-surface px-4 py-2 md:hidden">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-white"
            aria-label="Open menu"
          >
            <svg className="h-5 w-5 text-ink" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        </div>

        <div className="card min-w-0 flex-1 overflow-y-auto md:min-h-0 p-4 md:p-6">{children}</div>
      </div>
    </div>
  );
}
