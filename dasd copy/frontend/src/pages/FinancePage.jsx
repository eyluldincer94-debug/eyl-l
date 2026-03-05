import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import api from "@/lib/api";
import { toast } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const financeSchema = z.object({
  entry_type: z.enum(["income", "expense"]),
  company_id: z.string().optional(),
  category: z.string().min(2, "Kategori gerekli"),
  amount: z.coerce.number().positive("Tutar > 0 olmalı"),
  entry_date: z.string().min(8, "Tarih gerekli"),
  note: z.string().optional(),
});

export const FinancePage = ({ user }) => {
  const [entries, setEntries] = useState([]);
  const [companies, setCompanies] = useState([]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm({
    resolver: zodResolver(financeSchema),
    defaultValues: { entry_type: "expense" },
  });

  const companyMap = useMemo(
    () => Object.fromEntries(companies.map((company) => [company.id, company.name])),
    [companies],
  );

  const totals = useMemo(() => {
    const income = entries.filter((entry) => entry.entry_type === "income").reduce((acc, curr) => acc + Number(curr.amount), 0);
    const expense = entries.filter((entry) => entry.entry_type === "expense").reduce((acc, curr) => acc + Number(curr.amount), 0);
    return { income, expense, net: income - expense };
  }, [entries]);

  const fetchData = async () => {
    try {
      const [entryRes, companyRes] = await Promise.all([api.get("/finance"), api.get("/companies")]);
      setEntries(entryRes.data);
      setCompanies(companyRes.data);
    } catch {
      toast.error("Gelir-gider verileri alınamadı");
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const onSubmit = async (values) => {
    try {
      await api.post("/finance", values);
      toast.success("Kayıt eklendi");
      reset({ entry_type: "expense" });
      fetchData();
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Kayıt eklenemedi");
    }
  };

  return (
    <section className="space-y-8" data-testid="finance-page">
      <header data-testid="finance-header">
        <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Finans</p>
        <h1 className="mt-2 text-4xl font-bold md:text-5xl">Gelir & Gider</h1>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3" data-testid="finance-summary-cards">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4" data-testid="finance-income-card">
          <p className="text-xs uppercase tracking-wide text-zinc-500">Toplam Gelir</p>
          <p className="mt-2 text-2xl font-bold text-emerald-300" data-testid="finance-income-value">₺{totals.income.toLocaleString("tr-TR")}</p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4" data-testid="finance-expense-card">
          <p className="text-xs uppercase tracking-wide text-zinc-500">Toplam Gider</p>
          <p className="mt-2 text-2xl font-bold text-rose-300" data-testid="finance-expense-value">₺{totals.expense.toLocaleString("tr-TR")}</p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4" data-testid="finance-net-card">
          <p className="text-xs uppercase tracking-wide text-zinc-500">Net</p>
          <p className={`mt-2 text-2xl font-bold ${totals.net >= 0 ? "text-sky-300" : "text-amber-300"}`} data-testid="finance-net-value">₺{totals.net.toLocaleString("tr-TR")}</p>
        </div>
      </div>

      {user?.role === "admin" && (
        <article className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5" data-testid="finance-create-card">
          <h2 className="text-base md:text-lg">Yeni Gelir/Gider Kaydı</h2>
          <form className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3" onSubmit={handleSubmit(onSubmit)} data-testid="finance-create-form">
            <select {...register("entry_type")} className="h-9 rounded-md border border-zinc-700 bg-zinc-950 px-3 text-sm" data-testid="finance-entry-type-select">
              <option value="income">Gelir</option>
              <option value="expense">Gider</option>
            </select>
            <select {...register("company_id")} className="h-9 rounded-md border border-zinc-700 bg-zinc-950 px-3 text-sm" data-testid="finance-company-select">
              <option value="">Firma (opsiyonel)</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>{company.name}</option>
              ))}
            </select>
            <Input {...register("category")} placeholder="Kategori" className="border-zinc-700 bg-zinc-950" data-testid="finance-category-input" />
            <Input type="number" step="0.01" {...register("amount")} placeholder="Tutar" className="border-zinc-700 bg-zinc-950" data-testid="finance-amount-input" />
            <Input type="date" {...register("entry_date")} className="border-zinc-700 bg-zinc-950" data-testid="finance-date-input" />
            <Input {...register("note")} placeholder="Not" className="border-zinc-700 bg-zinc-950" data-testid="finance-note-input" />
            <Button type="submit" disabled={isSubmitting} className="bg-zinc-100 text-zinc-950 hover:bg-white md:col-span-3" data-testid="finance-create-submit-button">Kaydı Ekle</Button>
          </form>
        </article>
      )}

      <article className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5" data-testid="finance-table-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm" data-testid="finance-table">
            <thead className="text-zinc-400">
              <tr>
                <th className="px-3 py-2 text-left">Tarih</th>
                <th className="px-3 py-2 text-left">Tür</th>
                <th className="px-3 py-2 text-left">Firma</th>
                <th className="px-3 py-2 text-left">Kategori</th>
                <th className="px-3 py-2 text-left">Tutar</th>
                <th className="px-3 py-2 text-left">Not</th>
              </tr>
            </thead>
            <tbody>
              {entries.length > 0 ? (
                entries.map((entry) => (
                  <tr key={entry.id} className="border-t border-zinc-800" data-testid={`finance-row-${entry.id}`}>
                    <td className="px-3 py-3 text-zinc-300">{entry.entry_date}</td>
                    <td className={`px-3 py-3 capitalize ${entry.entry_type === "income" ? "text-emerald-300" : "text-rose-300"}`}>
                      {entry.entry_type === "income" ? "Gelir" : "Gider"}
                    </td>
                    <td className="px-3 py-3 text-zinc-300">{companyMap[entry.company_id] || "-"}</td>
                    <td className="px-3 py-3 text-zinc-300">{entry.category}</td>
                    <td className="px-3 py-3 text-zinc-200">₺{Number(entry.amount).toLocaleString("tr-TR")}</td>
                    <td className="px-3 py-3 text-zinc-400">{entry.note || "-"}</td>
                  </tr>
                ))
              ) : (
                <tr data-testid="finance-empty-state">
                  <td colSpan={6} className="px-3 py-8 text-center text-zinc-500">Gelir/gider kaydı bulunamadı.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
};
