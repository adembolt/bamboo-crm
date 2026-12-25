"use server";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { normalizePhone } from "@/lib/format";

async function requireDesk() {
  const s = await requireSession();
  if (!s.profile || !["owner", "manager", "reception"].includes(s.profile.role)) throw new Error("Bu işlem için yetkiniz yok.");
  return s;
}

/** Sohbetten elle yazılan mesaj: kuyruğa "manual" olarak girer, köprü bekletmeden gönderir */
export async function sendChatMessage(phone: string, text: string) {
  const { user } = await requireDesk();
  const to = normalizePhone(phone);
  const body = text.trim();
  if (!to || !/^\+\d{8,15}$/.test(to)) return { ok: false as const, error: "Geçersiz numara." };
  if (!body) return { ok: false as const, error: "Mesaj boş." };
  if (body.length > 4000) return { ok: false as const, error: "Mesaj çok uzun (en fazla 4000 karakter)." };
  const db = createAdminClient();
  const { data: br } = await db.from("wa_bridge").select("send_enabled, state").eq("id", 1).maybeSingle();
  if (!br?.send_enabled) return { ok: false as const, error: "WhatsApp gönderimi kapalı (Ayarlar → WhatsApp)." };
  const { data: c } = await db.from("customers").select("id").eq("phone", to).limit(1).maybeSingle();
  const { error } = await db.from("wa_outbox").insert({ to_phone: to, body, kind: "manual", customer_id: c?.id ?? null, created_by: user.id });
  if (error) return { ok: false as const, error: error.message };
  await markChatRead(to);
  revalidatePath("/panel/whatsapp");
  return { ok: true as const };
}

/** Sohbet CRM'de okundu sayılır (WhatsApp'a "okundu" bildirimi gönderilmez) */
export async function markChatRead(phone: string) {
  const { supabase } = await requireDesk();
  await supabase.from("wa_chat_reads").upsert({ phone, read_at: new Date().toISOString() }, { onConflict: "phone" });
  return { ok: true as const };
}

/** Hazır cevap ekle (sık yazılan mesajlar: adres, çalışma saatleri, fiyat listesi …) */
export async function addQuickReply(title: string, body: string) {
  const { supabase, user } = await requireDesk();
  const t = title.trim().slice(0, 60), b = body.trim().slice(0, 4000);
  if (!t || !b) return { ok: false as const, error: "Başlık ve mesaj gerekli." };
  const { error } = await supabase.from("wa_quick_replies").insert({ title: t, body: b, created_by: user.id });
  if (error) return { ok: false as const, error: error.message };
  revalidatePath("/panel/whatsapp");
  return { ok: true as const };
}

/** Hazır cevabı sil */
export async function deleteQuickReply(id: string) {
  const { supabase } = await requireDesk();
  if (!/^[0-9a-f-]{36}$/.test(id)) return { ok: false as const, error: "Geçersiz kayıt." };
  const { error } = await supabase.from("wa_quick_replies").delete().eq("id", id);
  if (error) return { ok: false as const, error: error.message };
  revalidatePath("/panel/whatsapp");
  return { ok: true as const };
}
