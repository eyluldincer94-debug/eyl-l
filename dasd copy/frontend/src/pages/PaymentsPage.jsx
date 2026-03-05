import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useLocation, useNavigate } from "react-router-dom";
import { CheckCircle2, CreditCard, Landmark, Loader2 } from "lucide-react";
import api from "@/lib/api";
import { toast } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const paymentSchema = z.object({
  company_id: z.string().min(1, "Firma seçin"),
  title: z.string().min(2, "Başlık gerekli"),
  amount: z.coerce.number().positive("Tutar > 0 olmalı"),
  currency: z.string().min(3),
  due_date: z.string().min(8, "Vade tarihi gerekli"),
  payment_method: z.enum(["stripe", "paytr", "eft"]),
  notes: z.string().optional(),
});

const statusClassName = {
  pending: "text-amber-300",
  manual_review: "text-sky-300",
  paid: "text-emerald-300",
};

export const PaymentsPage = ({ user }) => {
  const [payments, setPayments] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [polling, setPolling] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm({
    resolver: zodResolver(paymentSchema),
    defaultValues: { currency: "usd", payment_method: "stripe" },
  });

  const companyMap = useMemo(
    () => Object.fromEntries(companies.map((company) => [company.id, company.name])),
    [companies],
  );

  const fetchData = async () => {
    try {
      const [paymentRes, companyRes] = await Promise.all([api.get("/payments"), api.get("/companies")]);
      setPayments(paymentRes.data);
      setCompanies(companyRes.data);
    } catch {
      toast.error("Ödeme verileri alınamadı");
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    const sessionId = new URLSearchParams(location.search).get("session_id");
    if (!sessionId || polling) {
      return;
    }

    const pollStatus = async () => {
      setPolling(true);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          const response = await api.get(`/payments/checkout/status/${sessionId}`);
          if (response.data.payment_status === "paid") {
            toast.success("Stripe ödemesi başarılı");
            fetchData();
            navigate("/app/payments", { replace: true });
            setPolling(false);
            return;
          }
          if (response.data.status === "expired") {
            toast.error("Ödeme süresi doldu");
            navigate("/app/payments", { replace: true });
            setPolling(false);
            return;
          }
        } catch {
          toast.error("Ödeme durumu sorgulanamadı");
          break;
        }
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
      setPolling(false);
    };

    pollStatus();
  }, [location.search, navigate, polling]);

  const onSubmit = async (values) => {
    try {
      await api.post("/payments", values);
      toast.success("Ödeme kaydı oluşturuldu");
      reset({ currency: "usd", payment_method: "stripe" });
      fetchData();
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Ödeme kaydı oluşturulamadı");
    }
  };

  const handleStripeCheckout = async (paymentId) => {
    try {
      const response = await api.post(`/payments/${paymentId}/checkout/session`, {
        origin_url: window.location.origin,
      });
      window.location.href = response.data.url;
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Stripe oturumu başlatılamadı");
    }
  };

  const handleManualNotify = async (paymentId, method) => {
    const referenceCode = window.prompt(`${method.toUpperCase()} referans kodunu girin:`);
    if (!referenceCode) {
      return;
    }
    const note = window.prompt("Not (opsiyonel):") || "";

    try {
      await api.post(`/payments/${paymentId}/manual-notify`, {
        payment_method: method,
        reference_code: referenceCode,
        note,
      });
      toast.success("Bildirim admin onayına gönderildi");
      fetchData();
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Bildirim gönderilemedi");
    }
  };

  const handleManualConfirm = async (paymentId) => {
    try {
      await api.post(`/payments/${paymentId}/manual-confirm`);
      toast.success("Manuel ödeme onaylandı");
      fetchData();
    } catch {
      toast.error("Manuel ödeme onaylanamadı");
    }
  };

  return (
    <section className="space-y-8" data-testid="payments-page">
      <header data-testid="payments-header">
        <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Tahsilat Yönetimi</p>
        <h1 className="mt-2 text-4xl font-bold md:text-5xl">Ödemeler</h1>
      </header>

      {user?.role === "admin" && (
        <article className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5" data-testid="payment-create-card">
          <h2 className="text-base md:text-lg">Yeni Ödeme Talebi</h2>
          <form className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3" onSubmit={handleSubmit(onSubmit)} data-testid="payment-create-form">
            <select {...register("company_id")} className="h-9 rounded-md border border-zinc-700 bg-zinc-950 px-3 text-sm" data-testid="payment-company-select">
              <option value="">Firma seç</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>{company.name}</option>
              ))}
            </select>
            <Input {...register("title")} placeholder="Ödeme başlığı" className="border-zinc-700 bg-zinc-950" data-testid="payment-title-input" />
            <Input type="number" step="0.01" {...register("amount")} placeholder="Tutar" className="border-zinc-700 bg-zinc-950" data-testid="payment-amount-input" />
            <Input type="date" {...register("due_date")} className="border-zinc-700 bg-zinc-950" data-testid="payment-due-date-input" />
            <select {...register("payment_method")} className="h-9 rounded-md border border-zinc-700 bg-zinc-950 px-3 text-sm" data-testid="payment-method-select">
              <option value="stripe">Stripe</option>
              <option value="paytr">PayTR</option>
              <option value="eft">EFT/Havale</option>
            </select>
            <Input {...register("currency")} placeholder="Para birimi (usd/try)" className="border-zinc-700 bg-zinc-950" data-testid="payment-currency-input" />
            <Input {...register("notes")} placeholder="Not" className="border-zinc-700 bg-zinc-950 md:col-span-3" data-testid="payment-notes-input" />
            <Button type="submit" disabled={isSubmitting} className="bg-zinc-100 text-zinc-950 hover:bg-white md:col-span-3" data-testid="payment-create-submit-button">
              Ödeme Talebi Oluştur
            </Button>
          </form>
        </article>
      )}

      <article className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5" data-testid="payments-table-card">
        {polling && (
          <div className="mb-4 inline-flex items-center gap-2 rounded-lg border border-sky-800 bg-sky-900/30 px-3 py-2 text-sm text-sky-200" data-testid="payment-polling-info">
            <Loader2 className="h-4 w-4 animate-spin" /> Stripe ödeme durumu kontrol ediliyor...
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-sm" data-testid="payments-table">
            <thead className="text-zinc-400">
              <tr>
                <th className="px-3 py-2 text-left">Başlık</th>
                <th className="px-3 py-2 text-left">Firma</th>
                <th className="px-3 py-2 text-left">Tutar</th>
                <th className="px-3 py-2 text-left">Vade</th>
                <th className="px-3 py-2 text-left">Yöntem</th>
                <th className="px-3 py-2 text-left">Durum</th>
                <th className="px-3 py-2 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody>
              {payments.length > 0 ? (
                payments.map((payment) => (
                  <tr key={payment.id} className="border-t border-zinc-800" data-testid={`payment-row-${payment.id}`}>
                    <td className="px-3 py-3 text-zinc-200">{payment.title}</td>
                    <td className="px-3 py-3 text-zinc-300">{companyMap[payment.company_id] || "-"}</td>
                    <td className="px-3 py-3 text-zinc-300">{Number(payment.amount).toLocaleString("tr-TR")} {payment.currency?.toUpperCase()}</td>
                    <td className="px-3 py-3 text-zinc-300">{payment.due_date}</td>
                    <td className="px-3 py-3 text-zinc-300 uppercase">{payment.payment_method}</td>
                    <td className={`px-3 py-3 capitalize ${statusClassName[payment.status] || "text-zinc-300"}`} data-testid={`payment-status-${payment.id}`}>
                      {payment.status === "manual_review" ? "Onay Bekliyor" : payment.status}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-2">
                        {user?.role === "customer" && payment.status !== "paid" && payment.payment_method === "stripe" && (
                          <Button size="sm" className="bg-emerald-500 text-zinc-950 hover:bg-emerald-400" onClick={() => handleStripeCheckout(payment.id)} data-testid={`pay-with-stripe-button-${payment.id}`}>
                            <CreditCard className="mr-1 h-4 w-4" /> Stripe Öde
                          </Button>
                        )}

                        {user?.role === "customer" && payment.status !== "paid" && ["paytr", "eft"].includes(payment.payment_method) && (
                          <Button size="sm" variant="secondary" onClick={() => handleManualNotify(payment.id, payment.payment_method)} data-testid={`manual-notify-button-${payment.id}`}>
                            <Landmark className="mr-1 h-4 w-4" /> Ödeme Bildir
                          </Button>
                        )}

                        {user?.role === "admin" && payment.status === "manual_review" && (
                          <Button size="sm" className="bg-sky-500 text-zinc-950 hover:bg-sky-400" onClick={() => handleManualConfirm(payment.id)} data-testid={`manual-confirm-button-${payment.id}`}>
                            <CheckCircle2 className="mr-1 h-4 w-4" /> Onayla
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr data-testid="payments-empty-state">
                  <td colSpan={7} className="px-3 py-8 text-center text-zinc-500">Ödeme kaydı bulunamadı.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
};
