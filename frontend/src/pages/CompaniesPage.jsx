import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, Plus } from "lucide-react";
import api from "@/lib/api";
import { toast } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const companySchema = z.object({
  name: z.string().min(2, "Firma adı gerekli"),
  contact_person: z.string().min(2, "Yetkili kişi gerekli"),
  contact_email: z.string().email("Geçerli e-posta girin").optional().or(z.literal("")),
  phone: z.string().optional(),
  notes: z.string().optional(),
});

export const CompaniesPage = ({ user }) => {
  const [companies, setCompanies] = useState([]);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(companySchema) });

  const fetchCompanies = async () => {
    try {
      const response = await api.get("/companies");
      setCompanies(response.data);
    } catch {
      toast.error("Firma listesi alınamadı");
    }
  };

  useEffect(() => {
    fetchCompanies();
  }, []);

  const onSubmit = async (values) => {
    try {
      await api.post("/companies", values);
      toast.success("Firma eklendi");
      reset();
      fetchCompanies();
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Firma eklenemedi");
    }
  };

  return (
    <section className="space-y-8" data-testid="companies-page">
      <header data-testid="companies-header">
        <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Firma Yönetimi</p>
        <h1 className="mt-2 text-4xl font-bold md:text-5xl">Firmalar</h1>
      </header>

      {user?.role === "admin" && (
        <article className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5" data-testid="company-create-card">
          <h2 className="text-base md:text-lg">Yeni Firma Ekle</h2>
          <form className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2" onSubmit={handleSubmit(onSubmit)} data-testid="company-create-form">
            <div>
              <Input {...register("name")} placeholder="Firma adı" className="border-zinc-700 bg-zinc-950" data-testid="company-name-input" />
              {errors.name && <p className="mt-1 text-xs text-rose-300" data-testid="company-name-error">{errors.name.message}</p>}
            </div>
            <div>
              <Input {...register("contact_person")} placeholder="Yetkili kişi" className="border-zinc-700 bg-zinc-950" data-testid="company-contact-person-input" />
              {errors.contact_person && <p className="mt-1 text-xs text-rose-300" data-testid="company-contact-person-error">{errors.contact_person.message}</p>}
            </div>
            <Input {...register("contact_email")} placeholder="E-posta" className="border-zinc-700 bg-zinc-950" data-testid="company-email-input" />
            <Input {...register("phone")} placeholder="Telefon" className="border-zinc-700 bg-zinc-950" data-testid="company-phone-input" />
            <Input {...register("notes")} placeholder="Not" className="border-zinc-700 bg-zinc-950 md:col-span-2" data-testid="company-notes-input" />
            <Button type="submit" disabled={isSubmitting} className="bg-zinc-100 text-zinc-950 hover:bg-white md:col-span-2" data-testid="company-create-submit-button">
              <Plus className="mr-2 h-4 w-4" /> Firma Ekle
            </Button>
          </form>
        </article>
      )}

      <article className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5" data-testid="companies-table-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm" data-testid="companies-table">
            <thead className="text-zinc-400">
              <tr>
                <th className="px-3 py-2 text-left">Firma</th>
                <th className="px-3 py-2 text-left">Yetkili</th>
                <th className="px-3 py-2 text-left">E-posta</th>
                <th className="px-3 py-2 text-left">Telefon</th>
                <th className="px-3 py-2 text-left">Not</th>
              </tr>
            </thead>
            <tbody>
              {companies.length > 0 ? (
                companies.map((company) => (
                  <tr key={company.id} className="border-t border-zinc-800" data-testid={`company-row-${company.id}`}>
                    <td className="px-3 py-3 text-zinc-200">
                      <span className="inline-flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-indigo-300" />
                        {company.name}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-zinc-300">{company.contact_person}</td>
                    <td className="px-3 py-3 text-zinc-300">{company.contact_email || "-"}</td>
                    <td className="px-3 py-3 text-zinc-300">{company.phone || "-"}</td>
                    <td className="px-3 py-3 text-zinc-400">{company.notes || "-"}</td>
                  </tr>
                ))
              ) : (
                <tr data-testid="companies-empty-state">
                  <td colSpan={5} className="px-3 py-8 text-center text-zinc-500">
                    Firma kaydı bulunamadı.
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
