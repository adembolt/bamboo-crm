"use client";
import { useState } from "react";
import { useT } from "@/lib/i18n/client";

/** Uygulama penceresinde tarayıcı düğmesi yok: sayfayı sunucudan baştan yükler, en güncel veriyi gösterir. */
export function RefreshButton({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  if (compact) return (
    <button type="button" className={`text-[13px] opacity-80 hover:opacity-100 flex items-center gap-1 ${className}`} title={t("Sayfayı yenile (en güncel veriler)")} disabled={busy}
      onClick={() => { setBusy(true); window.location.reload(); }}>
      <span aria-hidden className={busy ? "inline-block animate-spin" : "inline-block"}>⟳</span>{t("Yenile")}
    </button>
  );
  return (
    <button
      type="button"
      className={`btn ghost sm w-full justify-center gap-2 ${className}`}
      title={t("Sayfayı yenile (en güncel veriler)")}
      disabled={busy}
      onClick={() => { setBusy(true); window.location.reload(); }}
    >
      <span aria-hidden className={busy ? "inline-block animate-spin" : "inline-block"}>⟳</span>
      {busy ? t("Yenileniyor…") : t("Yenile")}
    </button>
  );
}
