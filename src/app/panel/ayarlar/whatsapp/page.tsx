import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { getWaStatus, setSendEnabled } from "./actions";
import { WaPanel } from "./wa-panel";

export async function generateMetadata() {
  return { title: (await getT())("WhatsApp bağlantısı") };
}

export default async function WhatsAppPage() {
  const { supabase } = await requireManager();
  const t = await getT();
  const r = await getWaStatus();
  const [{ data: br }, { data: out }] = await Promise.all([
    supabase.from("wa_bridge").select("send_enabled").eq("id", 1).maybeSingle(),
    supabase.from("wa_outbox").select("id, to_phone, kind, status, error, created_at, sent_at").order("created_at", { ascending: false }).limit(15),
  ]);
  const on = !!br?.send_enabled;
  const ST: Record<string, string> = { queued: "Sırada", sending: "Gönderiliyor", sent: "Gönderildi", failed: "Gönderilemedi", cancelled: "İptal" };
  return (
    <div className="grid gap-4 max-w-2xl">
      <header>
        <Link href="/panel/ayarlar" className="text-sm text-muted">← {t("Ayarlar")}</Link>
        <h1 className="text-xl font-bold">{t("WhatsApp bağlantısı")}</h1>
        <p className="text-sm text-muted">{t("Salon numarasını, salondaki açık kalan Mac üzerinden QR okutarak CRM'e bağlayın (WhatsApp Web gibi).")}</p>
      </header>
      {r.ok ? <WaPanel initial={r.data} /> : <p className="pill bad">{r.error}</p>}
      <section className="panel grid gap-2">
        <div className="flex items-center gap-3 flex-wrap">
          <b>{t("Otomatik mesaj gönderimi")}</b>
          <span className={`pill ${on ? "good" : "warn"}`}>{on ? t("Açık") : t("Kapalı")}</span>
          <form action={setSendEnabled} className="ml-auto">
            <input type="hidden" name="on" value={on ? "0" : "1"} />
            <button className={`btn sm ${on ? "ghost" : ""}`}>{on ? t("Kapat") : t("Aç")}</button>
          </form>
        </div>
        <p className="text-xs text-muted">{t("Açıkken CRM'in hazırladığı mesajlar (ör. online randevu onayı) bu numaradan kendiliğinden gönderilir. Kapalıyken hiçbir mesaj gitmez; 12 saatten eski bekleyen mesajlar gönderilmez.")}</p>
        {(out ?? []).length > 0 && (
          <table className="text-xs w-full">
            <thead><tr className="text-left text-muted"><th>{t("Zaman")}</th><th>{t("Numara")}</th><th>{t("Tür")}</th><th>{t("Durum")}</th></tr></thead>
            <tbody>
              {(out ?? []).map((m) => (
                <tr key={m.id} className="border-t border-line">
                  <td>{new Intl.DateTimeFormat("tr-TR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" }).format(new Date(m.created_at))}</td>
                  <td>{m.to_phone}</td>
                  <td>{m.kind}</td>
                  <td title={m.error ?? ""}>{t(ST[m.status] ?? m.status)}{m.error ? ` · ${m.error}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
