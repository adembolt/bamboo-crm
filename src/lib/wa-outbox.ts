import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { DEFAULT_TEMPLATES } from "@/lib/brand-voice";
import { fill, fmtForLocale, fmtTime, pickLocale, type MsgLocale } from "@/lib/messages";
import { normalizePhone } from "@/lib/format";

/** Online talep onaylanınca müşteriye gidecek onay mesajını wa_outbox kuyruğuna ekler.
    Köprü (bridge.mjs) yalnız wa_bridge.send_enabled açıkken kuyruktan alıp gönderir. */
export async function queueOnlineConfirmed(o: { requestId: string; visitId: string; customerId: string | null; createdBy?: string | null }) {
  const db = createAdminClient();
  const { data: r } = await db
    .from("booking_requests")
    .select("first_name, last_name, phone, locale, starts_at, service:services(name_tr, name_en, name_ru), staff:staff(full_name)")
    .eq("id", o.requestId)
    .single();
  if (!r) return null;
  const phone = normalizePhone(r.phone);
  if (!/^\+\d{10,15}$/.test(phone)) return null;
  const loc: MsgLocale = pickLocale({ locale: r.locale, phone, first_name: r.first_name, last_name: r.last_name });
  const { data: tpl } = await db.from("message_templates").select("body").eq("kind", "online_confirmed").eq("locale", loc).maybeSingle();
  const { data: st } = await db.from("settings").select("business_name").eq("id", 1).maybeSingle();
  const svc = r.service as unknown as { name_tr: string; name_en: string | null; name_ru: string | null } | null;
  const staff = r.staff as unknown as { full_name: string } | null;
  const svcName = (loc === "en" ? svc?.name_en : loc === "ru" ? svc?.name_ru : null) || svc?.name_tr || "";
  const body = fill(tpl?.body || DEFAULT_TEMPLATES.online_confirmed[loc], {
    ad: (r.first_name || "").trim(),
    tarih: fmtForLocale(r.starts_at, loc),
    saat: fmtTime(r.starts_at),
    hizmetler: svcName,
    personel: staff?.full_name ?? "",
    salon: st?.business_name || "Bamboo Beauty Lifes",
  });
  // Aynı ziyaret için ikinci kez kuyruğa girmesin
  const { data: dup } = await db.from("wa_outbox").select("id").eq("visit_id", o.visitId).eq("kind", "online_confirmed").neq("status", "cancelled").limit(1);
  if (dup?.length) return dup[0].id as string;
  const { data: ins } = await db
    .from("wa_outbox")
    .insert({ to_phone: phone, body, kind: "online_confirmed", visit_id: o.visitId, customer_id: o.customerId, created_by: o.createdBy ?? null, meta_start: new Date(r.starts_at).toISOString() })
    .select("id")
    .single();
  return (ins?.id as string) ?? null;
}

/** Yeni online talep geldiğinde salonun bağlı WhatsApp numarasına kısa bildirim */
export async function queueSalonNotice(requestId: string) {
  const db = createAdminClient();
  const [{ data: br }, { data: r }] = await Promise.all([
    db.from("wa_bridge").select("phone").eq("id", 1).maybeSingle(),
    db.from("booking_requests").select("first_name, last_name, phone, starts_at, notes, service:services(name_tr), staff:staff(full_name)").eq("id", requestId).single(),
  ]);
  const to = normalizePhone(br?.phone ?? "");
  if (!r || !/^\+\d{10,15}$/.test(to)) return null;
  const svc = r.service as unknown as { name_tr: string } | null;
  const staff = r.staff as unknown as { full_name: string } | null;
  const lines = [
    "🔔 Yeni online randevu talebi",
    "",
    `• ${[r.first_name, r.last_name].filter(Boolean).join(" ")} · ${r.phone}`,
    `• ${fmtForLocale(r.starts_at, "tr")}, saat ${fmtTime(r.starts_at)}`,
    `• ${svc?.name_tr ?? ""}${staff?.full_name ? ` · ${staff.full_name}` : ""}`,
    r.notes ? `• Not: ${String(r.notes).slice(0, 200)}` : "",
    "",
    "Onaylamak için: CRM → Online talepler",
  ].filter((l, i, a) => l !== "" || (a[i - 1] ?? "") !== "");
  const { data: ins } = await db.from("wa_outbox")
    .insert({ to_phone: to, body: lines.join("\n").trim(), kind: "salon_new_request", dedupe_key: `salon_new_request:${requestId}` })
    .select("id").single();
  return (ins?.id as string) ?? null;
}
