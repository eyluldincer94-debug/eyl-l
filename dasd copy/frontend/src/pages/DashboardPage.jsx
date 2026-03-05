import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import api from "@/lib/api";
import { toast } from "@/components/ui/sonner";
import { StatCard } from "@/components/shared/StatCard";

const money = (amount) => `₺${Number(amount || 0).toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`;

export const DashboardPage = ({ user }) => {
  const [summary, setSummary] = useState(null);

  const fetchSummary = async () => {
    try {
      const response = await api.get("/dashboard/summary");
      setSummary(response.data);
    } catch {
      toast.error("Dashboard verileri alınamadı");
    }
  };

  useEffect(() => {
    fetchSummary();
  }, []);

  const stats = useMemo(() => summary?.stats || {}, [summary]);
  const monthlyFinance = summary?.monthly_finance || [];
  const paymentBreakdown = summary?.payment_breakdown || [];
  const upcomingServices = summary?.upcoming_services || [];

  return (
    <section className="space-y-8" data-testid="dashboard-page">
      <header data-testid="dashboard-header">
        <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Genel Bakış</p>
        <h1 className="mt-2 text-4xl font-bold md:text-5xl">Merhaba, {user?.full_name || user?.username}</h1>
        <p className="mt-2 text-sm text-zinc-400" data-testid="dashboard-subtitle">
          Domain/hosting bitişleri, ödeme takibi ve gelir-gider performansı tek ekranda.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-12" data-testid="dashboard-stats-grid">
        <div className="md:col-span-6 xl:col-span-3">
          <StatCard testId="stat-card-companies" title="Firma Sayısı" value={stats.company_count || 0} subtitle="Kayıtlı aktif firmalar" accent="indigo" />
        </div>
        <div className="md:col-span-6 xl:col-span-3">
          <StatCard testId="stat-card-expiries" title="Yaklaşan Bitiş" value={stats.upcoming_expiry_count || 0} subtitle="30 gün içindeki servisler" accent="amber" />
        </div>
        <div className="md:col-span-6 xl:col-span-3">
          <StatCard testId="stat-card-pending" title="Bekleyen Ödeme" value={money(stats.pending_payment_amount)} subtitle={`${stats.pending_payment_count || 0} kayıt`} accent="rose" />
        </div>
        <div className="md:col-span-6 xl:col-span-3">
          <StatCard testId="stat-card-net" title="Net Durum" value={money(stats.net_total)} subtitle={`Gelir: ${money(stats.income_total)} | Gider: ${money(stats.expense_total)}`} accent="emerald" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-12" data-testid="dashboard-charts-grid">
        <article className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5 md:col-span-8" data-testid="income-expense-chart-card">
          <h2 className="text-base text-zinc-200 md:text-lg">Aylık Gelir / Gider</h2>
          <div className="mt-4 h-72" data-testid="income-expense-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyFinance}>
                <CartesianGrid stroke="#27272a" strokeDasharray="3 3" />
                <XAxis dataKey="month" stroke="#a1a1aa" />
                <YAxis stroke="#a1a1aa" />
                <Tooltip contentStyle={{ background: "#18181b", border: "1px solid #27272a" }} />
                <Bar dataKey="income" fill="#10b981" radius={[8, 8, 0, 0]} />
                <Bar dataKey="expense" fill="#ef4444" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5 md:col-span-4" data-testid="payment-breakdown-card">
          <h2 className="text-base text-zinc-200 md:text-lg">Ödeme Dağılımı</h2>
          <div className="mt-4 h-72" data-testid="payment-breakdown-chart">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={paymentBreakdown} dataKey="value" nameKey="name" outerRadius={92} innerRadius={52}>
                  {paymentBreakdown.map((entry, index) => (
                    <Cell key={entry.name} fill={index === 0 ? "#10b981" : "#f59e0b"} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ background: "#18181b", border: "1px solid #27272a" }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="space-y-1 text-sm text-zinc-300" data-testid="payment-breakdown-legend">
            {paymentBreakdown.map((item) => (
              <li key={item.name} data-testid={`payment-breakdown-${item.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>
                {item.name}: {item.value}
              </li>
            ))}
          </ul>
        </article>
      </div>

      <article className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5" data-testid="upcoming-services-card">
        <h2 className="text-base text-zinc-200 md:text-lg">Yaklaşan Domain/Hosting Bitişleri</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[660px] text-sm" data-testid="upcoming-services-table">
            <thead className="text-zinc-400">
              <tr>
                <th className="px-3 py-2 text-left">Servis</th>
                <th className="px-3 py-2 text-left">Tip</th>
                <th className="px-3 py-2 text-left">Bitiş</th>
                <th className="px-3 py-2 text-left">Kalan Gün</th>
              </tr>
            </thead>
            <tbody>
              {upcomingServices.length > 0 ? (
                upcomingServices.map((service) => (
                  <tr key={service.id} className="border-t border-zinc-800" data-testid={`upcoming-service-row-${service.id}`}>
                    <td className="px-3 py-2 text-zinc-200">{service.name}</td>
                    <td className="px-3 py-2 capitalize text-zinc-300">{service.service_type}</td>
                    <td className="px-3 py-2 text-zinc-300">{service.expiry_date}</td>
                    <td className="px-3 py-2 text-amber-300">{service.days_left}</td>
                  </tr>
                ))
              ) : (
                <tr data-testid="upcoming-services-empty-state">
                  <td colSpan={4} className="px-3 py-6 text-center text-zinc-500">
                    Yaklaşan bitiş kaydı yok.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
};
