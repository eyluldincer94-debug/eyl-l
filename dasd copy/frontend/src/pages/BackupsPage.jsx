import { useEffect, useMemo, useState } from "react";
import { Download, Trash2, UploadCloud } from "lucide-react";
import api from "@/lib/api";
import { toast } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const BackupsPage = ({ user }) => {
  const [companies, setCompanies] = useState([]);
  const [backups, setBackups] = useState([]);
  const [file, setFile] = useState(null);
  const [companyId, setCompanyId] = useState("");
  const [note, setNote] = useState("");
  const [uploading, setUploading] = useState(false);

  const companyMap = useMemo(
    () => Object.fromEntries(companies.map((company) => [company.id, company.name])),
    [companies],
  );

  const fetchData = async () => {
    try {
      const [companyRes, backupRes] = await Promise.all([api.get("/companies"), api.get("/backups")]);
      setCompanies(companyRes.data);
      setBackups(backupRes.data);
      if (!companyId && companyRes.data.length > 0) {
        setCompanyId(companyRes.data[0].id);
      }
    } catch {
      toast.error("Yedek verileri alınamadı");
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleUpload = async (event) => {
    event.preventDefault();
    if (!file || !companyId) {
      toast.error("Dosya ve firma seçimi zorunlu");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);
    formData.append("company_id", companyId);
    formData.append("note", note);

    setUploading(true);
    try {
      await api.post("/backups/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      toast.success("Yedek dosyası yüklendi");
      setFile(null);
      setNote("");
      fetchData();
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Yedek yüklenemedi");
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (backup) => {
    try {
      const response = await api.get(`/backups/${backup.id}/download`, { responseType: "blob" });
      const fileUrl = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = fileUrl;
      link.setAttribute("download", backup.original_name);
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success("Yedek indirildi");
    } catch {
      toast.error("Yedek indirilemedi");
    }
  };

  const handleDelete = async (backupId) => {
    try {
      await api.delete(`/backups/${backupId}`);
      toast.success("Yedek silindi");
      fetchData();
    } catch {
      toast.error("Yedek silinemedi");
    }
  };

  return (
    <section className="space-y-8" data-testid="backups-page">
      <header data-testid="backups-header">
        <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Dosya Yönetimi</p>
        <h1 className="mt-2 text-4xl font-bold md:text-5xl">Website Yedekleri</h1>
      </header>

      <article className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5" data-testid="backup-upload-card">
        <h2 className="text-base md:text-lg">Yedek Dosya Yükle</h2>
        <form className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3" onSubmit={handleUpload} data-testid="backup-upload-form">
          <select className="h-9 rounded-md border border-zinc-700 bg-zinc-950 px-3 text-sm" value={companyId} onChange={(event) => setCompanyId(event.target.value)} data-testid="backup-company-select">
            <option value="">Firma seç</option>
            {companies.map((company) => (
              <option key={company.id} value={company.id}>{company.name}</option>
            ))}
          </select>
          <Input type="file" onChange={(event) => setFile(event.target.files?.[0] || null)} className="border-zinc-700 bg-zinc-950 file:text-zinc-200" data-testid="backup-file-input" />
          <Input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Not" className="border-zinc-700 bg-zinc-950" data-testid="backup-note-input" />
          <Button type="submit" className="bg-zinc-100 text-zinc-950 hover:bg-white md:col-span-3" disabled={uploading} data-testid="backup-upload-submit-button">
            <UploadCloud className="mr-2 h-4 w-4" /> {uploading ? "Yükleniyor..." : "Yedeği Yükle"}
          </Button>
        </form>
      </article>

      <article className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5" data-testid="backup-table-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm" data-testid="backups-table">
            <thead className="text-zinc-400">
              <tr>
                <th className="px-3 py-2 text-left">Dosya Adı</th>
                <th className="px-3 py-2 text-left">Firma</th>
                <th className="px-3 py-2 text-left">Boyut</th>
                <th className="px-3 py-2 text-left">Yükleme Tarihi</th>
                <th className="px-3 py-2 text-left">Not</th>
                <th className="px-3 py-2 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody>
              {backups.length > 0 ? (
                backups.map((backup) => (
                  <tr key={backup.id} className="border-t border-zinc-800" data-testid={`backup-row-${backup.id}`}>
                    <td className="px-3 py-3 text-zinc-200">{backup.original_name}</td>
                    <td className="px-3 py-3 text-zinc-300">{companyMap[backup.company_id] || "-"}</td>
                    <td className="px-3 py-3 text-zinc-300">{(backup.file_size / 1024).toFixed(1)} KB</td>
                    <td className="px-3 py-3 text-zinc-300">{new Date(backup.uploaded_at).toLocaleString("tr-TR")}</td>
                    <td className="px-3 py-3 text-zinc-400">{backup.note || "-"}</td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex gap-2">
                        <Button variant="secondary" size="sm" onClick={() => handleDownload(backup)} data-testid={`backup-download-button-${backup.id}`}>
                          <Download className="h-4 w-4" />
                        </Button>
                        {user?.role === "admin" && (
                          <Button variant="ghost" size="sm" className="text-rose-300 hover:bg-rose-500/10 hover:text-rose-200" onClick={() => handleDelete(backup.id)} data-testid={`backup-delete-button-${backup.id}`}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr data-testid="backups-empty-state">
                  <td colSpan={6} className="px-3 py-8 text-center text-zinc-500">Yedek dosya kaydı bulunamadı.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
};
