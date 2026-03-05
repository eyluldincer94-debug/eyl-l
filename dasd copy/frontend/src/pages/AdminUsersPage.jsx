import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import api from "@/lib/api";
import { toast } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const userSchema = z.object({
  username: z.string().min(3, "Kullanıcı adı gerekli"),
  password: z.string().min(4, "Şifre gerekli"),
  full_name: z.string().min(2, "Ad soyad gerekli"),
  email: z.string().email("Geçersiz e-posta").optional().or(z.literal("")),
  role: z.enum(["admin", "customer"]),
  company_ids_text: z.string().optional(),
});

export const AdminUsersPage = () => {
  const [users, setUsers] = useState([]);
  const [companies, setCompanies] = useState([]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(userSchema),
    defaultValues: { role: "customer" },
  });

  const fetchData = async () => {
    try {
      const [usersRes, companiesRes] = await Promise.all([api.get("/users"), api.get("/companies")]);
      setUsers(usersRes.data);
      setCompanies(companiesRes.data);
    } catch {
      toast.error("Kullanıcı verileri alınamadı");
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const onSubmit = async (values) => {
    const companyIds = (values.company_ids_text || "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    try {
      await api.post("/users", {
        username: values.username,
        password: values.password,
        full_name: values.full_name,
        email: values.email || null,
        role: values.role,
        company_ids: companyIds,
      });
      toast.success("Kullanıcı oluşturuldu");
      reset({ role: "customer" });
      fetchData();
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Kullanıcı oluşturulamadı");
    }
  };

  return (
    <section className="space-y-8" data-testid="admin-users-page">
      <header data-testid="admin-users-header">
        <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Admin Panel</p>
        <h1 className="mt-2 text-4xl font-bold md:text-5xl">Kullanıcı Yönetimi</h1>
      </header>

      <article className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5" data-testid="user-create-card">
        <h2 className="text-base md:text-lg">Yeni Kullanıcı Ekle</h2>
        <form className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3" onSubmit={handleSubmit(onSubmit)} data-testid="user-create-form">
          <div>
            <Input {...register("username")} placeholder="Kullanıcı adı" className="border-zinc-700 bg-zinc-950" data-testid="user-username-input" />
            {errors.username && <p className="mt-1 text-xs text-rose-300" data-testid="user-username-error">{errors.username.message}</p>}
          </div>
          <div>
            <Input type="password" {...register("password")} placeholder="Şifre" className="border-zinc-700 bg-zinc-950" data-testid="user-password-input" />
            {errors.password && <p className="mt-1 text-xs text-rose-300" data-testid="user-password-error">{errors.password.message}</p>}
          </div>
          <Input {...register("full_name")} placeholder="Ad Soyad" className="border-zinc-700 bg-zinc-950" data-testid="user-fullname-input" />
          <Input {...register("email")} placeholder="E-posta" className="border-zinc-700 bg-zinc-950" data-testid="user-email-input" />
          <select {...register("role")} className="h-9 rounded-md border border-zinc-700 bg-zinc-950 px-3 text-sm" data-testid="user-role-select">
            <option value="customer">Müşteri</option>
            <option value="admin">Admin</option>
          </select>
          <Input {...register("company_ids_text")} placeholder="Firma ID (virgülle: id1,id2)" className="border-zinc-700 bg-zinc-950" data-testid="user-company-ids-input" />
          <Button type="submit" disabled={isSubmitting} className="bg-zinc-100 text-zinc-950 hover:bg-white md:col-span-3" data-testid="user-create-submit-button">Kullanıcıyı Oluştur</Button>
        </form>

        <div className="mt-4 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 text-xs text-zinc-400" data-testid="company-id-hint-box">
          <p>Firma ID kopyalama için:</p>
          <ul className="mt-2 space-y-1">
            {companies.map((company) => (
              <li key={company.id} data-testid={`company-id-hint-${company.id}`}>
                {company.name}: <span className="font-mono text-zinc-300">{company.id}</span>
              </li>
            ))}
          </ul>
        </div>
      </article>

      <article className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5" data-testid="users-table-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm" data-testid="users-table">
            <thead className="text-zinc-400">
              <tr>
                <th className="px-3 py-2 text-left">Kullanıcı Adı</th>
                <th className="px-3 py-2 text-left">Ad Soyad</th>
                <th className="px-3 py-2 text-left">Rol</th>
                <th className="px-3 py-2 text-left">E-posta</th>
                <th className="px-3 py-2 text-left">Firma ID'leri</th>
              </tr>
            </thead>
            <tbody>
              {users.map((appUser) => (
                <tr key={appUser.id} className="border-t border-zinc-800" data-testid={`user-row-${appUser.id}`}>
                  <td className="px-3 py-3 text-zinc-200">{appUser.username}</td>
                  <td className="px-3 py-3 text-zinc-300">{appUser.full_name}</td>
                  <td className="px-3 py-3 capitalize text-sky-300">{appUser.role}</td>
                  <td className="px-3 py-3 text-zinc-300">{appUser.email || "-"}</td>
                  <td className="px-3 py-3 font-mono text-xs text-zinc-400">{(appUser.company_ids || []).join(", ") || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
};
