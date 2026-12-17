"use client";
import { useT } from "@/lib/i18n/client";

/** DIKIDI'deki mavi "Yeni randevu" düğmesi: takvimde yeni randevu penceresini açar */
export function NewApptButton() {
  const t = useT();
  return <button type="button" className="dk-btn dk-blue" onClick={() => window.dispatchEvent(new Event("bamboo-cal-new"))}>＋ {t("Yeni randevu")}</button>;
}
