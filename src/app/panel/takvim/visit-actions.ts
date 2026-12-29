"use server";
import { revalidatePath } from "next/cache";
import { applyCustomerSearch } from "@/lib/customer-search";
import { requireOps, requireManager } from "@/lib/auth";
import { localToIso, todayIso, normalizePhone } from "@/lib/format";
import type { VisitStatus } from "@/lib/database.types";
import { getT } from "@/lib/i18n/server";
import { pickResource, roomConflictText } from "@/lib/resources";
import { createAdminClient } from "@/lib/supabase/server";

/** Personel girişi: ziyarette başka personelin etkin hizmeti var mı (tümünü görmek için yönetici istemcisi) */
async function othersInVisit(visitId: string, staffId: string) {
  const { count } = await createAdminClient().from("visit_items").select("id", { count: "exact", head: true }).eq("visit_id", visitId).neq("staff_id", staffId).neq("status", "cancelled");
  return (count ?? 0) > 0;
}
const MIXED = "Bu randevuda başka personelin hizmeti de var; değişikliği salon yapar.";

const ISTANBUL = (iso: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(new Date(iso));
const HHMM = (iso: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Istanbul" }).format(new Date(iso));

/** Düzenleme ekranı için ziyaretin tüm ayrıntıları */
export async function getVisitDetail(visitId: string) {
  const { supabase } = await requireOps();
  const t = await getT();
  const { data: v } = await supabase.from("visits")
    .select("id, visit_date, status, source, notes, color, is_anonymous, remind_offsets, remind_confirm, review_request, promo_code, discount_percent, created_at, customer:customers(id, first_name, last_name, phone, email, notes, health_notes, health_flags, no_show_count, balance, loyalty_points, tags, locale), items:visit_items(id, service_id, service_name, staff_id, starts_at, ends_at, price, discount, status, break_min, package_id, service:services(duration_min))")
    .eq("id", visitId).single();
  if (!v) return { ok: false as const, error: t("Ziyaret bulunamadı.") };
  const cid = v.customer?.id;
  const [{ data: hist }, { data: msgs }, { data: files }, { data: audit }, { data: sale }] = await Promise.all([
    cid ? supabase.from("visits").select("id, visit_date, status, items:visit_items(service_name, price, discount, staff:staff!visit_items_staff_id_fkey(full_name))").eq("customer_id", cid).neq("id", visitId).order("visit_date", { ascending: false }).limit(12) : Promise.resolve({ data: [] as never[] }),
    supabase.from("message_log").select("kind, channel, body, sent_at").eq("visit_id", visitId).order("sent_at", { ascending: false }),
    supabase.from("visit_files").select("id, file_name, storage_path, mime, size_bytes, created_at").eq("visit_id", visitId).order("created_at"),
    supabase.from("audit_log").select("action, diff, created_at, actor_id").eq("entity", "visit").eq("entity_id", visitId).order("created_at", { ascending: false }).limit(30),
    supabase.from("sales").select("id, total").eq("visit_id", visitId).maybeSingle(),
  ]);
  // DIKIDI aynı ziyareti uzman başına ayrı satış tutar: diğer parçalar visit_ref ile bağlı
  const { data: parts } = sale ? await supabase.from("sales").select("id, total").eq("visit_ref", visitId) : { data: [] };
  // ödemeyle birlikte satılan ürünler (krem vb.)
  const saleIds = sale ? [sale.id, ...(parts ?? []).map((p) => p.id)] : [];
  const { data: prods } = saleIds.length ? await supabase.from("sale_items").select("name, qty, total").in("sale_id", saleIds).eq("kind", "product") : { data: [] };
  const { data: cforms } = cid ? await supabase.from("client_forms").select("id, form_key, form_date, status, visit_id").eq("customer_id", cid).order("form_date", { ascending: false }).limit(60) : { data: [] };
  const signed = await Promise.all((files ?? []).map(async (f) => {
    const { data } = await supabase.storage.from("visit-files").createSignedUrl(f.storage_path, 3600);
    return { ...f, url: data?.signedUrl ?? null };
  }));
  const actorIds = [...new Set((audit ?? []).map((a) => a.actor_id).filter(Boolean))] as string[];
  const { data: actors } = actorIds.length ? await supabase.from("profiles").select("id, full_name").in("id", actorIds) : { data: [] };
  const items = [...v.items].sort((a, b) => a.starts_at.localeCompare(b.starts_at)).map((i) => ({
    id: i.id, serviceId: i.service_id, serviceName: i.service_name, staffId: i.staff_id, time: HHMM(i.starts_at),
    duration: Math.max(5, Math.round((new Date(i.ends_at).getTime() - new Date(i.starts_at).getTime()) / 60000) - (i.break_min ?? 0)),
    price: Number(i.price), discount: Number(i.discount), status: i.status as VisitStatus, breakMin: i.break_min ?? 0, packageId: i.package_id,
  }));
  return {
    ok: true as const,
    visit: { id: v.id, date: v.visit_date, status: v.status as VisitStatus, source: v.source, notes: v.notes, color: v.color, isAnonymous: v.is_anonymous, remindOffsets: v.remind_offsets ?? [], remindConfirm: v.remind_confirm, reviewRequest: v.review_request, promoCode: v.promo_code, createdAt: v.created_at },
    customer: v.customer ? { ...v.customer, balance: Number(v.customer.balance) } : null,
    items,
    history: (hist ?? []).map((h) => ({ id: h.id, date: h.visit_date, status: h.status, services: h.items.map((i) => i.service_name).join(", "), staff: [...new Set(h.items.map((i) => i.staff?.full_name).filter(Boolean))].join(", "), total: h.items.reduce((s, i) => s + Number(i.price) - Number(i.discount), 0) })),
    messages: msgs ?? [],
    files: signed,
    audit: (audit ?? []).map((a) => ({ ...a, actor: actors?.find((x) => x.id === a.actor_id)?.full_name ?? "" })),
    sale: sale ? { id: sale.id, total: Number(sale.total) + (parts ?? []).reduce((s, p) => s + Number(p.total), 0), parts: 1 + (parts ?? []).length } : null,
    products: (prods ?? []).map((p) => ({ name: p.name, qty: Number(p.qty), total: Number(p.total) })),
    forms: (cforms ?? []).map((f) => ({ id: f.id, key: f.form_key, date: f.form_date, status: f.status, visitId: f.visit_id })),
  };
}

export type SaveLine = { id?: string; serviceId: string | null; serviceName: string; staffId: string | null; time: string; duration: number; price: number; discount: number };
export type SaveVisitInput = {
  visitId: string; date: string; lines: SaveLine[]; customerId: string | null; isAnonymous: boolean;
  status: VisitStatus; notes: string; color: string; remindOffsets: number[]; remindConfirm: boolean; reviewRequest: string; promoCode: string; breakMin: number;
  /** oda doluyken kullanıcı "Yine de kaydet" dedi */
  forceRoom?: boolean;
};

async function audit(action: string, visitId: string, diff: unknown) {
  const { supabase, user } = await requireOps();
  await supabase.from("audit_log").insert({ actor_id: user.id, action, entity: "visit", entity_id: visitId, diff });
}

export async function saveVisit(input: SaveVisitInput) {
  const { supabase: userDb, staffId } = await requireOps();
  const t = await getT();
  const lines = input.lines.filter((l) => l.serviceName.trim());
  if (staffId) for (const l of lines) l.staffId = staffId; // personel yalnız kendi adına randevu tutar
  if (!lines.length) return { ok: false as const, error: t("En az bir hizmet olmalı.") };
  for (const l of lines) if (!/^\d{2}:\d{2}$/.test(l.time) || !(l.duration > 0)) return { ok: false as const, error: t("Saat ve süre geçerli olmalı.") };

  const { data: before } = await userDb.from("visits").select("visit_date, status, customer_id, notes, color, items:visit_items(id, service_name, staff_id, starts_at, price, discount, status)").eq("id", input.visitId).single();
  const liveBefore = (before?.items ?? []).filter((i) => i.status !== "cancelled" || before?.status === "cancelled");
  if (!before) return { ok: false as const, error: t("Ziyaret bulunamadı.") };
  if (staffId) {
    if (await othersInVisit(input.visitId, staffId)) return { ok: false as const, error: t(MIXED) };
    const mine = new Set((before.items ?? []).map((i) => i.id));
    if (lines.some((l) => l.id && !mine.has(l.id))) return { ok: false as const, error: t("Ziyaret bulunamadı.") };
  }
  // personel: erişim yukarıda doğrulandı; kabin/çakışma kontrolleri tüm salonu görebilsin diye yazma yönetici istemcisiyle
  const supabase = staffId ? createAdminClient() : userDb;

  // Oda kontrolü (iptal edilmemiş randevularda): aynı saatte aynı odada başka işlem varsa uyar
  const roomOf: (string | null)[] = [];
  {
    const ord = lines.map((l, i) => ({ l, i })).sort((a, b) => a.l.time.localeCompare(b.l.time));
    const lastI = ord[ord.length - 1].i;
    const conflicts: string[] = [];
    const { data: cur } = await supabase.from("visit_items").select("id, resource_id").eq("visit_id", input.visitId);
    const curRoom = new Map((cur ?? []).map((x) => [x.id, x.resource_id]));
    for (const [i, l] of lines.entries()) {
      if (input.status === "cancelled" || input.status === "no_show") { roomOf[i] = l.id ? curRoom.get(l.id) ?? null : null; continue; }
      const starts = localToIso(input.date, l.time);
      const ends = new Date(new Date(starts).getTime() + (l.duration + (i === lastI ? Math.max(0, input.breakMin) : 0)) * 60000).toISOString();
      const room = await pickResource(supabase, l.serviceId, starts, ends, null, l.id ? curRoom.get(l.id) ?? null : null, input.visitId);
      roomOf[i] = room.resourceId;
      if (!room.ok) conflicts.push(roomConflictText(t, room, l.time));
    }
    if (conflicts.length && !input.forceRoom) return { ok: false as const, error: conflicts.join("\n"), roomConflict: true as const };
  }

  const { error: ve } = await supabase.from("visits").update({
    visit_date: input.date, customer_id: input.isAnonymous ? null : input.customerId, is_anonymous: input.isAnonymous, status: input.status,
    notes: input.notes, color: input.color, remind_offsets: input.remindOffsets, remind_confirm: input.remindConfirm,
    review_request: input.reviewRequest, promo_code: input.promoCode.trim().toUpperCase(),
  }).eq("id", input.visitId);
  if (ve) return { ok: false as const, error: ve.message.includes("visits_one_per_customer_day") ? t("Bu müşterinin o gün başka bir ziyareti var; hizmeti oraya ekleyin.") : ve.message };

  // Son satıra mola eklenir (ends_at uzar → çakışma kontrolü molayı da kapsar)
  const order = lines.map((l, i) => ({ l, i })).sort((a, b) => a.l.time.localeCompare(b.l.time));
  const lastIdx = order[order.length - 1].i;
  const keep = new Set(lines.filter((l) => l.id).map((l) => l.id!));
  // Kartta ✕ ile kaldırılan hizmet silinmez, "İptal" olarak kalır (geçmişte ve raporlarda görünsün)
  const removedItems = liveBefore.filter((i) => !keep.has(i.id));
  const removed = removedItems.map((i) => i.id);
  if (removed.length) await supabase.from("visit_items").update({ status: "cancelled" }).in("id", removed);
  // Önce mevcut kalemleri geçici olarak çakışma kontrolü dışına al (yer değiştirmelerde birbirleriyle çakışmasın)
  if (keep.size) await supabase.from("visit_items").update({ status: "cancelled" }).in("id", [...keep]);
  const itemStatus: VisitStatus = input.status === "cancelled" ? "cancelled" : input.status;
  for (const [i, l] of lines.entries()) {
    const brk = i === lastIdx ? Math.max(0, input.breakMin) : 0;
    const starts = localToIso(input.date, l.time);
    const ends = new Date(new Date(starts).getTime() + (l.duration + brk) * 60000).toISOString();
    const row = { service_id: l.serviceId, service_name: l.serviceName.trim().slice(0, 200), staff_id: l.staffId, starts_at: starts, ends_at: ends, resource_id: roomOf[i] ?? null, price: Math.max(0, l.price), discount: Math.max(0, Math.min(l.price, l.discount)), break_min: brk, status: itemStatus };
    const { error } = l.id ? await supabase.from("visit_items").update(row).eq("id", l.id) : await supabase.from("visit_items").insert({ ...row, visit_id: input.visitId });
    if (error) {
      // geri al: kalanları eski durumlarına döndür
      if (keep.size) await supabase.from("visit_items").update({ status: before.status as VisitStatus }).in("id", [...keep]).eq("status", "cancelled");
      return { ok: false as const, error: /overlap|23P01/.test(error.message + error.code) ? t("{time} — bu personelin o saatte başka randevusu var.", { time: l.time }) : error.message };
    }
  }

  // Gelmedi işaretlendiyse müşterinin gelmeme sayacını artır
  const custAfter = input.isAnonymous ? null : input.customerId;
  if (input.status === "no_show" && before.status !== "no_show" && custAfter) {
    const { data: cu } = await supabase.from("customers").select("no_show_count").eq("id", custAfter).single();
    await supabase.from("customers").update({ no_show_count: (cu?.no_show_count ?? 0) + 1 }).eq("id", custAfter);
  }
  const changes: string[] = [];
  if (before.visit_date !== input.date) changes.push(`tarih ${before.visit_date} → ${input.date}`);
  const ST: Record<string, string> = { pending: "onay bekliyor", confirmed: "onaylı", arrived: "geldi", completed: "tamamlandı", no_show: "gelmedi", cancelled: "iptal" };
  if (before.status !== input.status) changes.push(`durum: ${ST[before.status] ?? before.status} → ${ST[input.status] ?? input.status}`);
  if ((before.notes ?? "") !== input.notes) changes.push("yorum değişti");
  if (before.customer_id !== (input.isAnonymous ? null : input.customerId)) changes.push("müşteri değişti");
  const bItems = liveBefore.map((i) => `${HHMM(i.starts_at)} ${i.service_name} ${Number(i.price) - Number(i.discount)}`).sort().join(" | ");
  const aItems = lines.map((l) => `${l.time} ${l.serviceName} ${l.price - l.discount}`).sort().join(" | ");
  if (bItems !== aItems) changes.push(`hizmetler: ${aItems}`);
  if (removed.length) changes.push(`iptal edilen hizmet: ${removedItems.map((i) => `${HHMM(i.starts_at)} ${i.service_name}`).join(", ")}`);
  if (changes.length) await audit("güncellendi", input.visitId, changes);

  revalidatePath("/panel/takvim"); revalidatePath("/panel");
  return { ok: true as const };
}

/** Yeni randevu: büyük düzenleme penceresinden doğrudan oluşturur.
 *  Müşterinin o gün başka randevusu varsa hizmetler o randevuya eklenir (tek kart). */
export async function createVisit(input: Omit<SaveVisitInput, "visitId">) {
  const { supabase: userDb, user, staffId } = await requireOps();
  const supabase = staffId ? createAdminClient() : userDb; // personel: hizmetler zorla kendi adına (aşağıda)
  const t = await getT();
  const lines = input.lines.filter((l) => l.serviceName.trim());
  if (staffId) for (const l of lines) l.staffId = staffId;
  if (!lines.length) return { ok: false as const, error: t("En az bir hizmet olmalı.") };
  for (const l of lines) if (!/^\d{2}:\d{2}$/.test(l.time) || !(l.duration > 0)) return { ok: false as const, error: t("Saat ve süre geçerli olmalı.") };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { ok: false as const, error: t("Tarih geçersiz.") };
  const customerId = input.isAnonymous ? null : input.customerId;
  if (!customerId && !input.isAnonymous) return { ok: false as const, error: t("Müşteri seçin veya yeni müşteri girin.") };

  let visitId: string | null = null, created = false;
  if (customerId) {
    const { data: ex } = await supabase.from("visits").select("id").eq("customer_id", customerId).eq("visit_date", input.date).neq("status", "cancelled").maybeSingle();
    visitId = ex?.id ?? null;
  }
  if (!visitId) {
    const { data: v, error } = await supabase.from("visits").insert({
      customer_id: customerId, is_anonymous: input.isAnonymous, visit_date: input.date, status: input.status === "pending" ? "pending" : "confirmed", source: "salon",
      notes: input.notes, color: input.color, remind_offsets: input.remindOffsets, remind_confirm: input.remindConfirm,
      review_request: input.reviewRequest, promo_code: input.promoCode.trim().toUpperCase(), created_by: user.id,
    }).select("id").single();
    if (error || !v) return { ok: false as const, error: t("Ziyaret açılamadı: {msg}", { msg: error?.message ?? "" }) };
    visitId = v.id; created = true;
  }

  const order = lines.map((l, i) => ({ l, i })).sort((a, b) => a.l.time.localeCompare(b.l.time));
  const lastIdx = order[order.length - 1].i;
  const inserted: string[] = [];
  const undo = async () => {
    if (inserted.length) await supabase.from("visit_items").delete().in("id", inserted);
    if (created) await supabase.from("visits").delete().eq("id", visitId!);
  };
  for (const [i, l] of lines.entries()) {
    const brk = i === lastIdx ? Math.max(0, input.breakMin) : 0;
    const starts = localToIso(input.date, l.time);
    const ends = new Date(new Date(starts).getTime() + (l.duration + brk) * 60000).toISOString();
    const room = await pickResource(supabase, l.serviceId, starts, ends, null, null, visitId);
    if (!room.ok && !input.forceRoom) { await undo(); return { ok: false as const, error: roomConflictText(t, room, l.time), roomConflict: true as const }; }
    const { data: it, error } = await supabase.from("visit_items").insert({
      visit_id: visitId, service_id: l.serviceId, service_name: l.serviceName.trim().slice(0, 200), staff_id: l.staffId, starts_at: starts, ends_at: ends,
      resource_id: room.resourceId, price: Math.max(0, l.price), discount: Math.max(0, Math.min(l.price, l.discount)), break_min: brk, status: "confirmed",
    }).select("id").single();
    if (error || !it) {
      await undo();
      return { ok: false as const, error: error && /overlap|23P01/.test(error.message + error.code) ? t("{time} — bu personelin o saatte başka randevusu var.", { time: l.time }) : t("Kalem eklenemedi: {msg}", { msg: error?.message ?? "" }) };
    }
    inserted.push(it.id);
  }
  await audit(created ? "oluşturuldu" : "hizmet eklendi", visitId, lines.map((l) => `${l.time} ${l.serviceName} ${l.price - l.discount}`));
  revalidatePath("/panel/takvim"); revalidatePath("/panel");
  return { ok: true as const, visitId: visitId!, merged: !created };
}

export async function setVisitFlag(visitId: string, status: VisitStatus) {
  const { supabase, staffId } = await requireOps();
  if (staffId && await othersInVisit(visitId, staffId)) return { ok: false as const, error: (await getT())(MIXED) };
  const { data: v } = await supabase.from("visits").select("status, customer_id").eq("id", visitId).single();
  const { count: paid } = await supabase.from("sales").select("id", { count: "exact", head: true }).eq("visit_id", visitId);
  if (paid) return { ok: false as const, error: (await getT())("Ödemesi alınmış randevunun durumu değiştirilemez. Önce kasadan satışı iptal edin.") };
  const { error } = await supabase.from("visits").update({ status }).eq("id", visitId);
  if (error) return { ok: false as const, error: error.message };
  await supabase.from("visit_items").update({ status }).eq("visit_id", visitId).neq("status", "cancelled");
  if (status === "no_show" && v?.status !== "no_show" && v?.customer_id) {
    const { data: c } = await supabase.from("customers").select("no_show_count").eq("id", v.customer_id).single();
    await supabase.from("customers").update({ no_show_count: (c?.no_show_count ?? 0) + 1 }).eq("id", v.customer_id);
  }
  await audit({ confirmed: "onaylandı", pending: "onay bekliyor", arrived: "geldi", no_show: "gelmedi", cancelled: "iptal edildi", completed: "tamamlandı" }[status] ?? status, visitId, { from: v?.status, to: status });
  revalidatePath("/panel/takvim"); revalidatePath("/panel");
  return { ok: true as const };
}

/** Randevuyu tamamen siler (yalnızca yönetici). Ödemesi alınmış ya da tedavi kaydı olan randevu silinmez. */
export async function deleteVisit(visitId: string) {
  let s;
  try { s = await requireManager(); } catch (e) { return { ok: false as const, error: (e as Error).message }; }
  const { supabase } = s;
  const t = await getT();
  const { data: v } = await supabase.from("visits").select("visit_date, status, customer:customers(first_name, last_name), items:visit_items(id, service_name, starts_at, price, discount)").eq("id", visitId).single();
  if (!v) return { ok: false as const, error: t("Ziyaret bulunamadı.") };
  const { count: paid } = await supabase.from("sales").select("id", { count: "exact", head: true }).eq("visit_id", visitId);
  if (paid) return { ok: false as const, error: t("Ödemesi alınmış randevu silinemez. Önce ödemeyi iptal edin.") };
  const itemIds = v.items.map((i) => i.id);
  if (itemIds.length) {
    // treatment_logs tipli şemada yok; yalnızca sayım için tipsiz sorgu
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { count: logs } = await (supabase as any).from("treatment_logs").select("id", { count: "exact", head: true }).in("visit_item_id", itemIds) as { count: number | null };
    if (logs) return { ok: false as const, error: t("Bu randevuda tedavi kaydı var; silinemez. Bunun yerine iptal edin.") };
  }
  // Ekli dosyaları depodan da kaldır (satırlar randevuyla birlikte silinir)
  const { data: files } = await supabase.from("visit_files").select("storage_path").eq("visit_id", visitId);
  if (files?.length) await supabase.storage.from("visit-files").remove(files.map((f) => f.storage_path));
  const { error } = await supabase.from("visits").delete().eq("id", visitId);
  if (error) return { ok: false as const, error: error.message };
  const who = v.customer ? `${v.customer.first_name} ${v.customer.last_name}`.trim() : "anonim";
  await audit("silindi", visitId, [`${v.visit_date} · ${who}`, ...v.items.map((i) => `${HHMM(i.starts_at)} ${i.service_name} ${Number(i.price) - Number(i.discount)}`)]);
  revalidatePath("/panel/takvim"); revalidatePath("/panel");
  return { ok: true as const };
}

/** Randevu kartından ödemeyi iptal eder (kasadaki satış iptaliyle aynı: paket, hediye çeki, bakiye, puan geri alınır) */
export async function voidVisitSale(visitId: string) {
  try { await requireManager(); } catch (e) { return { ok: false as const, error: (e as Error).message }; }
  const { supabase } = await requireOps();
  const t = await getT();
  const { data: sale } = await supabase.from("sales").select("id, total").eq("visit_id", visitId).maybeSingle();
  if (!sale) return { ok: false as const, error: t("Bu randevunun ödemesi yok.") };
  const { voidSale } = await import("@/app/panel/kasa/actions");
  const r = await voidSale(sale.id);
  if (!r.ok) return r;
  await audit("ödeme iptal edildi", visitId, { tutar: Number(sale.total) });
  revalidatePath("/panel/takvim"); revalidatePath("/panel");
  return { ok: true as const };
}

/** Ödemesi alınmış randevunun yalnız tarihini/saatini düzeltir (Adem'in isteği: geçmiş randevularda da gün ve saat değişebilsin).
 *  Tüm hizmetler aynı farkla kayar (süreler korunur); satışın tarihi de yeni güne taşınır, böylece kasa günü ve bordro doğru güne düşer.
 *  Tutar, hizmet ve personel değişmez; müşteriye mesaj gitmez (tamamlanmış randevuya "saat değişti" mesajı gönderilmez). */
export async function shiftPaidVisit(visitId: string, date: string, time: string) {
  try { await requireManager(); } catch (e) { return { ok: false as const, error: (e as Error).message }; }
  const { supabase } = await requireOps();
  const t = await getT();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return { ok: false as const, error: t("Tarih veya saat geçersiz.") };
  const { data: v } = await supabase.from("visits").select("id, visit_date, status, items:visit_items(id, starts_at, ends_at, status)").eq("id", visitId).single();
  if (!v) return { ok: false as const, error: t("Ziyaret bulunamadı.") };
  const items = ((v.items ?? []) as { id: string; starts_at: string; ends_at: string; status: string }[]).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const active = items.filter((i) => i.status !== "cancelled");
  const first = (active[0] ?? items[0]);
  if (!first) return { ok: false as const, error: t("Randevuda hizmet yok.") };
  const delta = new Date(localToIso(date, time)).getTime() - new Date(first.starts_at).getTime();
  if (delta === 0 && date === v.visit_date) return { ok: true as const };
  // kendi kendine çakışmasın: ileri kaydırırken sondan, geri kaydırırken baştan
  for (const i of delta > 0 ? [...items].reverse() : items) {
    const { error } = await supabase.from("visit_items").update({
      starts_at: new Date(new Date(i.starts_at).getTime() + delta).toISOString(),
      ends_at: new Date(new Date(i.ends_at).getTime() + delta).toISOString(),
    }).eq("id", i.id);
    if (error) return { ok: false as const, error: error.message.includes("overlap") ? t("O saatte personel dolu.") : error.message };
  }
  await supabase.from("visits").update({ visit_date: date }).eq("id", visitId);
  if (date !== v.visit_date) {
    await supabase.from("sales").update({ sale_date: date }).eq("visit_id", visitId);
    await supabase.from("sales").update({ sale_date: date }).eq("visit_ref", visitId);
  }
  await audit("ödenmiş randevunun tarihi/saati değiştirildi", visitId, { from: `${v.visit_date} ${HHMM(first.starts_at)}`, to: `${date} ${time}` });
  revalidatePath("/panel/takvim"); revalidatePath("/panel");
  return { ok: true as const };
}

/** Aynı hizmetleri başka tarihe kopyalar (aynı saat, aynı personel) */
export async function repeatVisit(visitId: string, targetDate: string) {
  const { supabase, user } = await requireOps();
  const t = await getT();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return { ok: false as const, error: t("Tarih geçersiz.") };
  const { data: v } = await supabase.from("visits").select("customer_id, notes, color, remind_offsets, remind_confirm, review_request, items:visit_items(service_id, service_name, staff_id, starts_at, ends_at, price, discount, status, break_min)").eq("id", visitId).single();
  if (!v) return { ok: false as const, error: t("Ziyaret bulunamadı.") };
  let target: string | null = null;
  if (v.customer_id) { const { data: ex } = await supabase.from("visits").select("id").eq("customer_id", v.customer_id).eq("visit_date", targetDate).neq("status", "cancelled").maybeSingle(); target = ex?.id ?? null; }
  if (!target) {
    const { data: nv, error } = await supabase.from("visits").insert({ customer_id: v.customer_id, visit_date: targetDate, status: "confirmed", source: "salon", notes: v.notes, color: v.color, remind_offsets: v.remind_offsets, remind_confirm: v.remind_confirm, review_request: v.review_request, created_by: user.id }).select("id").single();
    if (error || !nv) return { ok: false as const, error: error?.message ?? t("Ziyaret açılamadı") };
    target = nv.id;
  }
  for (const i of v.items.filter((x) => x.status !== "cancelled")) {
    const starts = localToIso(targetDate, HHMM(i.starts_at));
    const ends = new Date(new Date(starts).getTime() + (new Date(i.ends_at).getTime() - new Date(i.starts_at).getTime())).toISOString();
    const { error } = await supabase.from("visit_items").insert({ visit_id: target, service_id: i.service_id, service_name: i.service_name, staff_id: i.staff_id, starts_at: starts, ends_at: ends, price: Number(i.price), discount: Number(i.discount), break_min: i.break_min, status: "confirmed" });
    if (error) return { ok: false as const, error: /overlap|23P01/.test(error.message + error.code) ? t("{when} — personel o saatte dolu.", { when: `${targetDate} ${HHMM(i.starts_at)}` }) : error.message };
  }
  await audit("tekrarlandı", visitId, { to: targetDate, visit: target });
  revalidatePath("/panel/takvim");
  return { ok: true as const, visitId: target, date: targetDate };
}

export async function checkPromo(code: string) {
  const { supabase } = await requireOps();
  const t = await getT();
  const c = code.trim().toUpperCase();
  if (!c) return { ok: false as const, error: t("Kod girin.") };
  const { data } = await supabase.from("promo_codes").select("percent, description, valid_until, is_active").eq("code", c).maybeSingle();
  if (!data || !data.is_active) return { ok: false as const, error: t("Geçersiz kod.") };
  if (data.valid_until && data.valid_until < todayIso()) return { ok: false as const, error: t("Kodun süresi dolmuş.") };
  return { ok: true as const, percent: Number(data.percent), description: data.description };
}

export async function addVisitFile(input: { visitId: string; customerId: string | null; path: string; name: string; mime: string; size: number }) {
  const { supabase, user } = await requireOps();
  const { error } = await supabase.from("visit_files").insert({ visit_id: input.visitId, customer_id: input.customerId, storage_path: input.path, file_name: input.name.slice(0, 200), mime: input.mime, size_bytes: input.size, created_by: user.id });
  if (error) return { ok: false as const, error: error.message };
  await audit("dosya eklendi", input.visitId, { file: input.name });
  return { ok: true as const };
}

export async function deleteVisitFile(id: string) {
  const { supabase } = await requireOps();
  const t = await getT();
  const { data: f } = await supabase.from("visit_files").select("visit_id, storage_path, file_name").eq("id", id).single();
  if (!f) return { ok: false as const, error: t("Dosya yok.") };
  await supabase.storage.from("visit-files").remove([f.storage_path]);
  await supabase.from("visit_files").delete().eq("id", id);
  await audit("dosya silindi", f.visit_id, { file: f.file_name });
  return { ok: true as const };
}

/** Müşterinin o gün için boş zamanı hesaplamak için personelin gün içi kalemleri */
export async function staffDayItems(date: string) {
  const { supabase } = await requireOps();
  const s = new Date(`${date}T00:00:00+03:00`).toISOString(), e = new Date(`${date}T23:59:59+03:00`).toISOString();
  const { data } = await supabase.from("visit_items").select("id, staff_id, starts_at, ends_at, status").gte("starts_at", s).lte("starts_at", e).not("status", "in", "(cancelled,no_show)");
  return (data ?? []).map((i) => ({ id: i.id, staffId: i.staff_id, start: HHMM(i.starts_at), end: HHMM(i.ends_at), day: ISTANBUL(i.starts_at) }));
}


/** Düzenleme ekranında yeni müşteri: telefon kayıtlıysa onu döndürür */
export async function quickCustomer(input: { first_name: string; last_name: string; phone: string }) {
  const { supabase: userDb, staffId } = await requireOps();
  // personel salondaki kayıtlı müşteriyi göremez; aynı telefon varsa yeni kayıt açmak yerine o kayıt kullanılır
  const supabase = staffId ? createAdminClient() : userDb;
  const t = await getT();
  const first = input.first_name.trim();
  if (!first) return { ok: false as const, error: t("Ad gerekli.") };
  const phone = normalizePhone(input.phone ?? "");
  if (phone) {
    const { data: ex } = await supabase.from("customers").select("id, first_name, last_name, phone").eq("phone", phone).maybeSingle();
    if (ex) return { ok: true as const, customer: ex };
  }
  const { data, error } = await userDb.from("customers").insert({ first_name: first, last_name: input.last_name.trim(), phone, source: "salon" }).select("id, first_name, last_name, phone").single();
  if (error || !data) return { ok: false as const, error: error?.message ?? t("Müşteri oluşturulamadı") };
  return { ok: true as const, customer: data };
}

/** Takvimde müşteri adı/telefonuna göre randevu arama (son 30 gün + gelecek) */
export async function searchAppointments(q: string) {
  const { supabase } = await requireOps();
  const term = q.trim().replace(/[%,()]/g, " ").slice(0, 60);
  if (term.length < 2) return [];
  const digits = term.replace(/\D/g, "");
  const parts = term.split(/\s+/).filter(Boolean);
  let cq = supabase.from("customers").select("id");
  if (digits.length >= 4 && parts.every((p) => /^[+\d][\d-]*$/.test(p))) cq = cq.ilike("phone", `%${digits.slice(-7)}%`);
  else cq = applyCustomerSearch(cq, term);
  const { data: cs } = await cq.limit(40);
  const ids = (cs ?? []).map((c) => c.id);
  if (!ids.length) return [];
  const from = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const { data } = await supabase.from("visits").select("id, visit_date, status, customer:customers(first_name, last_name, phone), items:visit_items(starts_at, service_name, status, staff:staff!visit_items_staff_id_fkey(full_name))")
    .in("customer_id", ids).gte("visit_date", from).neq("status", "cancelled").order("visit_date").limit(25);
  return (data ?? []).map((v) => {
    const its = v.items.filter((i) => i.status !== "cancelled").sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    return { id: v.id, date: v.visit_date, status: v.status, name: v.customer ? `${v.customer.first_name} ${v.customer.last_name}`.trim() : "", phone: v.customer?.phone ?? "",
      time: its[0] ? HHMM(its[0].starts_at) : "", services: its.map((i) => i.service_name).join(", "), staff: [...new Set(its.map((i) => i.staff?.full_name?.split(" ")[0]).filter(Boolean))].join(", ") };
  });
}

/** Müşterinin kayıt geçmişi (randevu penceresinde müşteri adının altında, DIKIDI "История записей" gibi) */
export async function getCustomerHistory(customerId: string, excludeVisitId?: string | null) {
  const { supabase } = await requireOps();
  if (!/^[0-9a-f-]{36}$/.test(customerId)) return { ok: false as const };
  const [{ data: vs }, { data: sales }] = await Promise.all([
    supabase.from("visits")
      .select("id, visit_date, status, items:visit_items(service_name, starts_at, price, discount, status, staff:staff!visit_items_staff_id_fkey(full_name))")
      .eq("customer_id", customerId).order("visit_date", { ascending: false }).limit(60),
    supabase.from("sales").select("visit_id, visit_ref, total").eq("customer_id", customerId),
  ]);
  const paid = new Map<string, number>();
  for (const s of sales ?? []) { const k = s.visit_id ?? s.visit_ref; if (k) paid.set(k, (paid.get(k) ?? 0) + Number(s.total)); }
  const rows = (vs ?? []).filter((v) => v.id !== excludeVisitId).map((v) => {
    const items = [...(v.items ?? [])].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    return {
      id: v.id, date: v.visit_date, status: v.status as VisitStatus,
      time: items[0] ? HHMM(items[0].starts_at) : "",
      services: items.filter((i) => i.status !== "cancelled").map((i) => i.service_name),
      staff: [...new Set(items.map((i) => i.staff?.full_name).filter(Boolean))].join(", "),
      total: items.filter((i) => i.status !== "cancelled").reduce((s, i) => s + Number(i.price) - Number(i.discount), 0),
      paid: paid.get(v.id) ?? 0,
    };
  });
  const done = rows.filter((r) => r.status === "completed");
  return {
    ok: true as const,
    rows,
    summary: {
      visits: done.length,
      paid: rows.reduce((s, r) => s + r.paid, 0),
      noShow: rows.filter((r) => r.status === "no_show").length,
      cancelled: rows.filter((r) => r.status === "cancelled").length,
      last: done[0]?.date ?? null,
    },
  };
}
