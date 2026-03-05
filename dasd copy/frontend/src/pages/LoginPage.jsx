import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, LockKeyhole, UserRound } from "lucide-react";
import api from "@/lib/api";
import { toast } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const loginSchema = z.object({
  username: z.string().min(3, "Kullanıcı adı gerekli"),
  password: z.string().min(4, "Şifre en az 4 karakter olmalı"),
});

export const LoginPage = ({ onLoginSuccess }) => {
  const [isLoading, setIsLoading] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (values) => {
    setIsLoading(true);
    try {
      const response = await api.post("/auth/login", values);
      onLoginSuccess(response.data);
      toast.success("Giriş başarılı");
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Giriş başarısız");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <section
      className="relative flex min-h-screen items-center justify-center overflow-hidden p-4"
      data-testid="login-page"
    >
      <div className="absolute left-1/2 top-1/2 h-[460px] w-[460px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-indigo-500/20 blur-3xl" />

      <div className="relative w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/80 p-7 backdrop-blur-xl md:p-8">
        <p className="text-xs uppercase tracking-[0.28em] text-zinc-500" data-testid="login-subtitle">
          Ajans Yönetim Sistemi
        </p>
        <h1 className="mt-3 text-4xl font-bold" data-testid="login-title">
          Güvenli Giriş
        </h1>
        <p className="mt-2 text-sm text-zinc-400" data-testid="login-description">
          Varsayılan admin: <span className="font-medium text-zinc-200">admin / admin123</span>
        </p>

        <form className="mt-7 space-y-4" onSubmit={handleSubmit(onSubmit)} data-testid="login-form">
          <label className="block" data-testid="login-username-field">
            <span className="mb-1.5 inline-flex text-sm text-zinc-300">Kullanıcı adı</span>
            <div className="relative">
              <UserRound className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
              <Input
                {...register("username")}
                className="border-zinc-700 bg-zinc-950/80 pl-9"
                placeholder="admin"
                data-testid="login-username-input"
              />
            </div>
            {errors.username && (
              <p className="mt-1 text-xs text-rose-300" data-testid="login-username-error">
                {errors.username.message}
              </p>
            )}
          </label>

          <label className="block" data-testid="login-password-field">
            <span className="mb-1.5 inline-flex text-sm text-zinc-300">Şifre</span>
            <div className="relative">
              <LockKeyhole className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
              <Input
                type="password"
                {...register("password")}
                className="border-zinc-700 bg-zinc-950/80 pl-9"
                placeholder="••••••••"
                data-testid="login-password-input"
              />
            </div>
            {errors.password && (
              <p className="mt-1 text-xs text-rose-300" data-testid="login-password-error">
                {errors.password.message}
              </p>
            )}
          </label>

          <Button
            type="submit"
            className="w-full bg-zinc-100 text-zinc-950 hover:bg-white"
            disabled={isLoading}
            data-testid="login-submit-button"
          >
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Giriş Yap"}
          </Button>
        </form>
      </div>
    </section>
  );
};
