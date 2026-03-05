import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Globe, Server, Trash2 } from "lucide-react";
import api from "@/lib/api";
import { toast } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const serviceSchema = z.object({
  company_id: z.string().min(1, "Firma seçin"),
  service_type: z.enum(["domain", "hosting"]),
  name: z.string().min(2, "Ad gerekli"),
  provider: z.string().min(2, "Sağlayıcı gerekli"),
  expiry_date: z.string().min(8, "Tarih gerekli"),
  renewal_cost: z.coerce.number().positive("Ücret > 0 olmalı"),
  notes: z.string().optional(),
});

const calculateDaysLeft = (dateStr) => {
  const target = new Date(dateStr);
  const now = new Date();
  const diff = Math.ceil((target - now) / (1000 * 60 * 60 * 24));
  return diff;
};

export const ServicesPage = ({ user }) => {
  const [services, setServices] = useState([]);
  const [companies, setCompanies] = useState([]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(serviceSchema),
    defaultValues: { service_type: "domain" },
  });

  const companyMap = useMemo(
    () => Object.fromEntries(companies.map((company) => [company.id, company.name])),
    [companies],
  );

  const fetchData = async () => {
    try {
      const [serviceRes, companyRes] = await Promise.all([api.get("/services"), api.get("/companies")]);
      setServices(serviceRes.data);
      setCompanies(companyRes.data);
    } catch {
      toast.error("Servis verileri alınamadı");
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const onSubmit = async (values) => {
    try {
      await api.post("/services", values);
      toast.success("Servis kaydı eklendi");
      reset({ service_type: "domain" });
      fetchData();
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Servis kaydı eklenemedi");
    }
  };

  const handleDelete = async (serviceId) => {
    try {
      await api.delete(`/services/${serviceId}`);
      toast.success("Servis kaydı silindi");
      fetchData();
    } catch {
      toast.error("Servis kaydı silinemedi");
    }
  };

  return (
    <section className="space-y-8" data-testid="services-page">
      <header data-testid="services-header">
        <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Süre Takibi</p>
        <h1 className="mt-2 text-4xl font-bold md:text-5xl">Domain & Hosting</h1>
      </header>

      {user?.role === "admin" && (
        <article className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5" data-testid="service-create-card">
          <h2 className="text-base md:text-lg">Yeni Servis Ekle</h2>
          <form className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3" onSubmit={handleSubmit(onSubmit)} data-testid="service-create-form">
            <div>
              <select {...register("company_id")} className="h-9 w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 text-sm" data-testid="service-company-select">
                <option value="">Firma seç</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>{company.name}</option>
                ))}
              </select>
              {errors.company_id && <p className="mt-1 text-xs text-rose-300" data-testid="service-company-error">{errors.company_id.message}</p>}
            </div>
            <select {...register("service_type")} className="h-9 rounded-md border border-zinc-700 bg-zinc-950 px-3 text-sm" data-testid="service-type-select">
              <option value="domain">Domain</option>
              <option value="hosting">Hosting</option>
            </select>
            <Input {...register("name")} placeholder="alanadiniz.com" className="border-zinc-700 bg-zinc-950" data-testid="service-name-input" />
            <Input {...register("provider")} placeholder="Sağlayıcı" className="border-zinc-700 bg-zinc-950" data-testid="service-provider-input" />
            <Input type="date" {...register("expiry_date")} className="border-zinc-700 bg-zinc-950" data-testid="service-expiry-input" />
            <Input type="number" step="0.01" {...register("renewal_cost")} placeholder="Yenileme ücreti" className="border-zinc-700 bg-zinc-950" data-testid="service-renewal-cost-input" />
            <Input {...register("notes")} placeholder="Not" className="border-zinc-700 bg-zinc-950 md:col-span-3" data-testid="service-notes-input" />
            <Button type="submit" disabled={isSubmitting} className="bg-zinc-100 text-zinc-950 hover:bg-white md:col-span-3" data-testid="service-create-submit-button">Servis Kaydet</Button>
          </form>
        </article>
      )}

      <article className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5" data-testid="services-table-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm" data-testid="services-table">
            <thead className="text-zinc-400">
              <tr>
                <th className="px-3 py-2 text-left">Servis</th>
                <th className="px-3 py-2 text-left">Firma</th>
                <th className="px-3 py-2 text-left">Sağlayıcı</th>
                <th className="px-3 py-2 text-left">Bitiş</th>
                <th className="px-3 py-2 text-left">Kalan Gün</th>
                <th className="px-3 py-2 text-left">Yenileme</th>
                {user?.role === "admin" && <th className="px-3 py-2 text-right">İşlem</th>}
              </tr>
            </thead>
            <tbody>
              {services.length > 0 ? (
                services.map((service) => {
                  const daysLeft = calculateDaysLeft(service.expiry_date);
                  const isUrgent = daysLeft <= 15;
                  return (
                    <tr key={service.id} className="border-t border-zinc-800" data-testid={`service-row-${service.id}`}>
                      <td className="px-3 py-3 text-zinc-200">
                        <span className="inline-flex items-center gap-2">
                          {service.service_type === "domain" ? <Globe className="h-4 w-4 text-sky-300" /> : <Server className="h-4 w-4 text-indigo-300" />}
                          {service.name}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-zinc-300">{companyMap[service.company_id] || "-"}</td>
                      <td className="px-3 py-3 text-zinc-300">{service.provider}</td>
                      <td className="px-3 py-3 text-zinc-300">{service.expiry_date}</td>
                      <td className={`px-3 py-3 ${isUrgent ? "text-rose-300" : "text-zinc-300"}`}>{daysLeft}</td>
                      <td className="px-3 py-3 text-zinc-300">₺{Number(service.renewal_cost).toLocaleString("tr-TR")}</td>
                      {user?.role === "admin" && (
                        <td className="px-3 py-3 text-right">
                          <Button variant="ghost" className="text-rose-300 hover:bg-rose-500/10 hover:text-rose-200" onClick={() => handleDelete(service.id)} data-testid={`service-delete-button-${service.id}`}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </td>
                      )}
                    </tr>
                  );
                })
              ) : (
                <tr data-testid="services-empty-state">
                  <td colSpan={7} className="px-3 py-8 text-center text-zinc-500">Servis kaydı bulunamadı.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
};
