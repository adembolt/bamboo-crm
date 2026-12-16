"use server";
import { revalidatePath } from "next/cache";
import { requireManager } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

export type RuleInput = {
  id?: string | null;
  name: string;
  is_active: boolean;
  days: number[];
  date_from: string;
  date_to: string;
  time_from: string;
  time_to: string;
  service_ids: string[];
  staff_ids: string[];
  mode: "percent" | "amount" | "fixed";
  value: number;
  online: boolean;
  sort_order: number;
};

const D = /^\d{4}-\d{2}-\d{2}$/, HM = /^([01]\d|2[0-3]):[0-5]\d$/, U = /^[0-9a-f-]{36}$/;

function refresh() { revalidatePath("/panel/ayarlar/esnek-fiyatlar"); revalidatePath("/panel/takvim"); revalidatePath("/randevu"); }

export async function saveRule(i: RuleInput) {
  const { supabase } = await requireManager();
  const t = await getT();
  const name = i.name.trim().slice(0, 80);
  if (!name) return { ok: false as const, error: t("Kurala bir ad verin.") };
  const days = [...new Set(i.days.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))].sort();
  const dateFrom = D.test(i.date_from) ? i.date_from : null, dateTo = D.test(i.date_to) ? i.date_to : null;
  if (dateFrom && dateTo && dateTo < dateFrom) return { ok: false as const, error: t("Bitiş tarihi başlangıçtan önce olamaz.") };
  const hasTime = !!(i.time_from || i.time_to);
  if (hasTime && (!HM.test(i.time_from) || !HM.test(i.time_to) || i.time_to <= i.time_from)) return { ok: false as const, error: t("Saat aralığını kontrol edin (bitiş başlangıçtan sonra olmalı).") };
  const value = Number(i.value);
  if (!Number.isFinite(value)) return { ok: false as const, error: t("Değeri kontrol edin.") };
  if (i.mode === "percent" && (value < -100 || value > 500)) return { ok: false as const, error: t("Yüzde -100 ile 500 arasında olmalı.") };
  if (i.mode === "fixed" && value < 0) return { ok: false as const, error: t("Sabit fiyat negatif olamaz.") };
  if (i.mode !== "fixed" && value === 0) return { ok: false as const, error: t("Değer 0 olamaz; indirim için eksi (ör. -20), zam için artı yazın.") };
  const row = {
    name, is_active: !!i.is_active, days,
    date_from: dateFrom, date_to: dateTo,
    time_from: hasTime ? i.time_from : null, time_to: hasTime ? i.time_to : null,
    service_ids: i.service_ids.filter((x) => U.test(x)), staff_ids: i.staff_ids.filter((x) => U.test(x)),
    mode: (["percent", "amount", "fixed"] as const).includes(i.mode) ? i.mode : "percent",
    value: Math.round(value * 100) / 100, online: !!i.online,
    sort_order: Number.isFinite(Number(i.sort_order)) ? Math.round(Number(i.sort_order)) : 100,
  };
  const { error } = i.id ? await supabase.from("price_rules").update(row).eq("id", i.id) : await supabase.from("price_rules").insert(row);
  if (error) return { ok: false as const, error: error.message };
  refresh();
  return { ok: true as const };
}

export async function toggleRule(id: string, active: boolean) {
  const { supabase } = await requireManager();
  const { error } = await supabase.from("price_rules").update({ is_active: active }).eq("id", id);
  if (error) return { ok: false as const, error: error.message };
  refresh();
  return { ok: true as const };
}

export async function deleteRule(id: string) {
  const { supabase } = await requireManager();
  const { error } = await supabase.from("price_rules").delete().eq("id", id);
  if (error) return { ok: false as const, error: error.message };
  refresh();
  return { ok: true as const };
}
