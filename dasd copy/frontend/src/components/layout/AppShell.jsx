import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import {
  CreditCard,
  FileSpreadsheet,
  Globe,
  LayoutDashboard,
  LogOut,
  Save,
  Server,
  ShieldCheck,
  TrendingDown,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";

const navItems = [
  { to: "/app/dashboard", label: "Dashboard", icon: LayoutDashboard, testId: "sidebar-link-dashboard" },
  { to: "/app/companies", label: "Firmalar", icon: Users, testId: "sidebar-link-companies" },
  { to: "/app/services", label: "Domain & Hosting", icon: Globe, testId: "sidebar-link-services" },
  { to: "/app/payments", label: "Ödemeler", icon: CreditCard, testId: "sidebar-link-payments" },
  { to: "/app/finance", label: "Gelir & Gider", icon: TrendingDown, testId: "sidebar-link-finance" },
  { to: "/app/reports", label: "Excel Rapor", icon: FileSpreadsheet, testId: "sidebar-link-reports" },
  { to: "/app/backups", label: "Yedekler", icon: Save, testId: "sidebar-link-backups" },
  { to: "/app/users", label: "Admin Panel", icon: ShieldCheck, adminOnly: true, testId: "sidebar-link-users" },
];

export const AppShell = ({ user, onLogout }) => {
  const location = useLocation();

  return (
    <div className="min-h-screen text-zinc-100" data-testid="app-shell-container">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-6 p-4 md:p-6 lg:flex-row lg:gap-8 lg:p-8">
        <aside
          className="lg:sticky lg:top-6 lg:h-[calc(100vh-3rem)] lg:w-72 rounded-2xl border border-zinc-800/90 bg-zinc-900/75 p-5 backdrop-blur-xl"
          data-testid="sidebar-navigation"
        >
          <div className="mb-6 border-b border-zinc-800 pb-5">
            <Link
              to="/app/dashboard"
              className="inline-flex items-center gap-2"
              data-testid="app-logo-link"
            >
              <Server className="h-5 w-5 text-indigo-400" />
              <span className="text-lg font-bold tracking-tight">Agency Command Center</span>
            </Link>
            <p
              className="mt-3 text-sm text-zinc-400"
              data-testid="sidebar-user-role-text"
            >
              {user?.full_name || user?.username} · {user?.role === "admin" ? "Admin" : "Müşteri"}
            </p>
          </div>

          <nav className="space-y-2" data-testid="sidebar-nav-list">
            {navItems
              .filter((item) => !item.adminOnly || user?.role === "admin")
              .map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    data-testid={item.testId}
                    className={({ isActive }) =>
                      `group flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition-all duration-200 ${
                        isActive
                          ? "border-indigo-500/60 bg-indigo-500/15 text-zinc-100"
                          : "border-transparent text-zinc-300 hover:-translate-y-0.5 hover:border-zinc-700 hover:bg-zinc-800/70"
                      }`
                    }
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </NavLink>
                );
              })}
          </nav>

          <Button
            variant="outline"
            className="mt-6 w-full border-zinc-700 bg-zinc-900 hover:bg-zinc-800"
            onClick={onLogout}
            data-testid="logout-button"
          >
            <LogOut className="mr-2 h-4 w-4" />
            Çıkış Yap
          </Button>
        </aside>

        <main className="min-w-0 flex-1" data-testid={`page-container-${location.pathname.replaceAll("/", "-")}`}>
          <div className="fade-in space-y-6 rounded-2xl border border-zinc-800/90 bg-zinc-900/55 p-4 backdrop-blur-sm md:p-6 lg:p-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
};
