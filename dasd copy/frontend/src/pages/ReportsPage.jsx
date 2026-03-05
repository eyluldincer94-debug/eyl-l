import { useState } from "react";
import { Download, FileSpreadsheet, Loader2 } from "lucide-react";
import api from "@/lib/api";
import { toast } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";

export const ReportsPage = () => {
  const [isDownloading, setIsDownloading] = useState(false);

  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      const response = await api.get("/reports/excel", { responseType: "blob" });
      const fileUrl = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = fileUrl;
      link.setAttribute("download", "agency-rapor.xlsx");
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success("Excel raporu indirildi");
    } catch {
      toast.error("Excel raporu indirilemedi");
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <section className="space-y-8" data-testid="reports-page">
      <header data-testid="reports-header">
        <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Raporlama</p>
        <h1 className="mt-2 text-4xl font-bold md:text-5xl">Excel Rapor İndirme</h1>
        <p className="mt-2 text-sm text-zinc-400" data-testid="reports-description">
          Firmalar, domain-hosting, ödemeler ve gelir-gider kayıtlarını tek tıkla Excel olarak alın.
        </p>
      </header>

      <article className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-6" data-testid="reports-download-card">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="inline-flex items-center gap-2 text-base md:text-lg" data-testid="reports-card-title">
              <FileSpreadsheet className="h-5 w-5 text-emerald-300" />
              Kapsamlı Ajans Raporu
            </h2>
            <p className="mt-1 text-sm text-zinc-400" data-testid="reports-card-subtitle">
              .xlsx formatı ile muhasebe veya ekip paylaşımı için hazırdır.
            </p>
          </div>

          <Button
            className="bg-emerald-400 text-zinc-950 hover:bg-emerald-300"
            onClick={handleDownload}
            disabled={isDownloading}
            data-testid="reports-download-button"
          >
            {isDownloading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Hazırlanıyor...
              </>
            ) : (
              <>
                <Download className="mr-2 h-4 w-4" /> Excel İndir
              </>
            )}
          </Button>
        </div>
      </article>
    </section>
  );
};
