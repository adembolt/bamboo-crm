"use server";
import { awardReferral } from "@/lib/referral";
import { revalidatePath } from "next/cache";
import { requireOps, requireManager } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { insertProductLines } from "@/lib/product-lines";
import type { PayMethod } from "@/lib/database.types";
import { loadKasaDay, type DayVisit } from "@/lib/queries/kasa";
import { restockSale, type ProductLine } from "@/app/panel/urunler/actions";
import { getT } from "@/lib/i18n/server";

export type CloseVisitInput = {
  visitId: string;
  discountPercent: number;
  payments: { method: PayMethod; amount: number; ref?: string }[]; // ref: hediye çeki kodu
  notes?: string;
  itemOverrides?: Record<string, number>; // visit_item_id -> fiyat
  packageUse?: Record<string, string>;    // visit_item_id -> customer_package_id (paketten düş, fiyat 0)
  products?: ProductLine[];               // ziyarete eklenen ürün satışları (indirim uygulanmaz)
};

/** Ziyareti kapatır: satış + kalemler + ödemeler oluşturur, ziyareti 'completed' yapar. */
export async function closeVisit(input: CloseVisitInput) {
  const { supabase: userDb, user, staffId } = await requireOps();
  const t = await getT();
  const { data: visit } = await userDb.from("visits").select("id, customer_id, visit_date, status").eq("id", input.visitId).single();
  if (!visit) return { ok: false as const, error: t("Ziyaret bulunamadı.") };
  if (visit.status === "no_show") return { ok: false as const, error: t("Bu randevu \"Gelmedi\" olarak işaretli. Müşteri geldiyse önce randevunun durumunu değiştirin.") };
  // Personel (kiracı) yalnız tamamen kendisine ait randevunun ödemesini nakit/kart/havale ile alır
  if (staffId) {
    const { count } = await createAdminClient().from("visit_items").select("id", { count: "exact", head: true }).eq("visit_id", visit.id).neq("staff_id", staffId).neq("status", "cancelled");
    if (count) return { ok: false as const, error: t("Bu randevuda başka personelin hizmeti de var; ödemeyi salon alır.") };
    if (input.payments.some((p) => Number(p.amount) > 0 && !["cash", "card", "transfer"].includes(p.method)) || Object.keys(input.packageUse ?? {}).length)
      return { ok: false as const, error: t("Paket, hediye çeki, puan ve bakiye ile ödemeyi salon alır.") };
    for (const l of input.products ?? []) l.staffId = staffId;
  }
  const supabase = staffId ? createAdminClient() : userDb;
  const { data: existing } = await supabase.from("sales").select("id").eq("visit_id", visit.id).maybeSingle();
  if (existing) return { ok: false as const, error: t("Bu ziyaret zaten kapatılmış.") };

  const { data: items } = await supabase.from("visit_items").select("id, service_name, staff_id, price, discount, status").eq("visit_id", visit.id).not("status", "in", "(cancelled,no_show)"); // gelinmeyen hizmet faturaya girmez
  const pkgUse = input.packageUse ?? {};
  // Paketten düşülecek kalemler: paket kalan seans kontrolü
  const pkgIds = [...new Set(Object.values(pkgUse))];
  const { data: pkgs } = pkgIds.length ? await supabase.from("customer_packages").select("id, total_sessions, used_sessions, is_active, customer_id").in("id", pkgIds) : { data: [] };
  for (const pid of pkgIds) {
    const p = pkgs?.find((x) => x.id === pid); const need = Object.values(pkgUse).filter((x) => x === pid).length;
    if (!p || !p.is_active || p.customer_id !== visit.customer_id) return { ok: false as const, error: t("Paket bulunamadı.") };
    if (p.total_sessions - p.used_sessions < need) return { ok: false as const, error: t("Pakette yeterli seans yok.") };
  }
  const lines = (items ?? []).map((i) => {
    const fromPkg = !!pkgUse[i.id];
    const unit = fromPkg ? 0 : input.itemOverrides?.[i.id] ?? Number(i.price);
    const disc = fromPkg ? 0 : Number(i.discount);
    return { visit_item_id: i.id, kind: "service" as const, name: fromPkg ? `${i.service_name} (paket)` : i.service_name, staff_id: i.staff_id, qty: 1, unit_price: unit, discount: disc, total: unit - disc };
  });
  // Hediye çeki / puan ödemeleri: bakiye kontrolü
  const gcPays = input.payments.filter((p) => p.method === "gift_card" && Number(p.amount) > 0);
  const { data: cards } = gcPays.length ? await supabase.from("gift_cards").select("id, code, balance, expires_at, min_spend, single_use, campaign").in("code", gcPays.map((p) => String(p.ref ?? "").trim().toUpperCase())) : { data: [] };
  for (const p of gcPays) {
    const c = cards?.find((x) => x.code === String(p.ref ?? "").trim().toUpperCase());
    if (!c) return { ok: false as const, error: t("Hediye çeki bulunamadı: {code}", { code: p.ref ?? "" }) };
    if (c.expires_at && c.expires_at < visit.visit_date) return { ok: false as const, error: t("Hediye çeki süresi dolmuş: {code}", { code: c.code }) };
    if (Number(c.balance) < Number(p.amount)) return { ok: false as const, error: t("Çek bakiyesi yetersiz ({code}: {balance}).", { code: c.code, balance: c.balance }) };
  }
  const { data: settings } = await supabase.from("settings").select("loyalty_earn_percent, loyalty_point_value, loyalty_max_pay_percent").eq("id", 1).single();
  const pointPays = input.payments.filter((p) => p.method === "points" && Number(p.amount) > 0).reduce((s, p) => s + Number(p.amount), 0);
  let customerPoints = 0;
  if (visit.customer_id) { const { data: cu } = await supabase.from("customers").select("loyalty_points").eq("id", visit.customer_id).single(); customerPoints = cu?.loyalty_points ?? 0; }
  const balancePay = input.payments.filter((p) => p.method === "balance" && Number(p.amount) > 0).reduce((s, p) => s + Number(p.amount), 0);
  let customerBalance = 0;
  if (visit.customer_id) { const { data: cb } = await supabase.from("customers").select("balance").eq("id", visit.customer_id).single(); customerBalance = Number(cb?.balance ?? 0); }
  if (balancePay > 0 && (!visit.customer_id || customerBalance + 0.001 < balancePay)) return { ok: false as const, error: t("Bakiye yetersiz (mevcut {n}).", { n: customerBalance }) };
  const pointValue = Number(settings?.loyalty_point_value ?? 1) || 1;
  const pointsNeeded = Math.ceil(pointPays / pointValue);
  if (pointPays > 0 && (!visit.customer_id || customerPoints < pointsNeeded)) return { ok: false as const, error: t("Yeterli puan yok (mevcut {have}, gereken {need}).", { have: customerPoints, need: pointsNeeded }) };
  const svcSubtotal = lines.reduce((s, l) => s + l.total, 0);
  const prodLines = (input.products ?? []).filter((l) => l.productId && l.qty > 0);
  const prodTotal = Math.round(prodLines.reduce((s, l) => s + l.qty * l.unitPrice, 0) * 100) / 100;
  const discount = Math.round(svcSubtotal * (Math.max(0, Math.min(100, input.discountPercent)) / 100) * 100) / 100;
  const subtotal = svcSubtotal + prodTotal;
  const total = Math.round((subtotal - discount) * 100) / 100;
  // Kampanya çeki: en az hizmet harcaması şartı
  for (const p of gcPays) {
    const c = cards?.find((x) => x.code === String(p.ref ?? "").trim().toUpperCase());
    if (c?.min_spend && svcSubtotal + 0.5 < Number(c.min_spend)) return { ok: false as const, error: t("{code} çeki en az {min} ₺ hizmet harcamasında geçerli (şu an {n} ₺).", { code: c.code, min: Number(c.min_spend), n: svcSubtotal }) };
  }
  const paid = input.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  if (Math.abs(paid - total) > 0.5) return { ok: false as const, error: t("Ödeme toplamı ({paid}) tutarla ({total}) eşleşmiyor.", { paid, total }) };
  const maxPointPay = Math.floor(total * Number(settings?.loyalty_max_pay_percent ?? 100) / 100);
  if (pointPays > maxPointPay + 0.5) return { ok: false as const, error: t("Puanla en fazla tutarın %{p} kadarı ödenebilir ({n}).", { p: Number(settings?.loyalty_max_pay_percent ?? 100), n: maxPointPay }) };

  const { data: sale, error } = await supabase
    .from("sales")
    .insert({ visit_id: visit.id, customer_id: visit.customer_id, sale_date: visit.visit_date, subtotal, discount, total, notes: input.notes ?? "", created_by: user.id })
    .select("id")
    .single();
  if (error || !sale) return { ok: false as const, error: error?.message ?? t("Satış oluşturulamadı") };

  // İndirimi kalemlere oransal dağıt (hak ediş net tutar üzerinden)
  const factor = svcSubtotal > 0 ? (svcSubtotal - discount) / svcSubtotal : 1;
  if (lines.length) await supabase.from("sale_items").insert(lines.map((l) => ({ ...l, sale_id: sale.id, total: Math.round(l.total * factor * 100) / 100 })));
  if (prodLines.length) await insertProductLines(supabase, user.id, sale.id, prodLines);
  const pays = input.payments.filter((p) => Number(p.amount) > 0).map((p) => ({ sale_id: sale.id, method: p.method, amount: Number(p.amount), ref: String(p.ref ?? "").trim().toUpperCase() }));
  if (pays.length) await supabase.from("sale_payments").insert(pays);
  // Paket seans düşümü
  for (const [itemId, pid] of Object.entries(pkgUse)) {
    const p = (pkgs ?? []).find((x) => x.id === pid);
    if (!p) continue;
    const used = (p.used_sessions += 1);
    await supabase.from("customer_packages").update({ used_sessions: used, is_active: used < p.total_sessions }).eq("id", pid);
    await supabase.from("visit_items").update({ package_id: pid, price: 0, discount: 0 }).eq("id", itemId);
  }
  // Hediye çeki bakiyesi
  for (const p of gcPays) {
    const c = cards!.find((x) => x.code === String(p.ref ?? "").trim().toUpperCase())!;
    // Tek kullanımlık kampanya çeki: kullanılınca kalan bakiye de kapanır
    await supabase.from("gift_cards").update({ balance: c.single_use ? 0 : Number(c.balance) - Number(p.amount) }).eq("id", c.id);
    await supabase.from("gift_card_uses").insert({ gift_card_id: c.id, sale_id: sale.id, amount: Number(p.amount) });
  }
  // Bakiye (balans) düşümü
  if (balancePay > 0 && visit.customer_id) {
    await supabase.from("customers").update({ balance: Math.round((customerBalance - balancePay) * 100) / 100 }).eq("id", visit.customer_id);
    await supabase.from("balance_ledger").insert({ customer_id: visit.customer_id, amount: -balancePay, reason: "Ziyaret ödemesi", sale_id: sale.id, created_by: user.id });
  }
  // Sadakat puanı: kullanım ve kazanım (hediye çeki/paket/puan/bakiye dışı ödemeler üzerinden)
  if (visit.customer_id) {
    const earnBase = pays.filter((p) => !["gift_card", "points", "package", "balance"].includes(p.method)).reduce((s, p) => s + p.amount, 0);
    const earned = Math.floor(earnBase * Number(settings?.loyalty_earn_percent ?? 0) / 100);
    const delta = earned - pointsNeeded;
    if (pointsNeeded) await supabase.from("loyalty_ledger").insert({ customer_id: visit.customer_id, points: -pointsNeeded, reason: "Ödemede kullanıldı", sale_id: sale.id });
    if (earned) await supabase.from("loyalty_ledger").insert({ customer_id: visit.customer_id, points: earned, reason: "Ziyaret kazanımı", sale_id: sale.id });
    if (delta) await supabase.from("customers").update({ loyalty_points: customerPoints + delta }).eq("id", visit.customer_id);
  }
  if (visit.customer_id) await awardReferral(supabase, visit.customer_id, sale.id).catch(() => {});
  await supabase.from("visits").update({ status: "completed", discount_percent: input.discountPercent }).eq("id", visit.id);
  await supabase.from("visit_items").update({ status: "completed" }).eq("visit_id", visit.id).not("status", "in", "(cancelled,no_show)");

  revalidatePath("/panel/kasa"); revalidatePath("/panel/takvim"); revalidatePath("/panel");
  return { ok: true as const, saleId: sale.id, total };
}

export async function voidSale(saleId: string) {
  const { supabase, user } = await requireManager();
  const { data: sale } = await supabase.from("sales").select("visit_id, customer_id").eq("id", saleId).single();
  // Geri al: paket seansları, hediye çeki bakiyesi, puanlar
  if (sale?.visit_id) {
    const { data: its } = await supabase.from("visit_items").select("id, package_id").eq("visit_id", sale.visit_id).not("package_id", "is", null);
    for (const it of its ?? []) {
      const { data: p } = await supabase.from("customer_packages").select("used_sessions").eq("id", it.package_id!).single();
      if (p) await supabase.from("customer_packages").update({ used_sessions: Math.max(0, p.used_sessions - 1), is_active: true }).eq("id", it.package_id!);
      await supabase.from("visit_items").update({ package_id: null }).eq("id", it.id);
    }
  }
  const { data: uses } = await supabase.from("gift_card_uses").select("gift_card_id, amount").eq("sale_id", saleId);
  for (const u of uses ?? []) { const { data: c } = await supabase.from("gift_cards").select("balance").eq("id", u.gift_card_id).single(); if (c) await supabase.from("gift_cards").update({ balance: Number(c.balance) + Number(u.amount) }).eq("id", u.gift_card_id); }
  const { data: bl } = await supabase.from("balance_ledger").select("amount").eq("sale_id", saleId);
  const bback = (bl ?? []).reduce((s, l) => s + Number(l.amount), 0);
  if (bback && sale?.customer_id) {
    const { data: cb } = await supabase.from("customers").select("balance").eq("id", sale.customer_id).single();
    await supabase.from("customers").update({ balance: Number(cb?.balance ?? 0) - bback }).eq("id", sale.customer_id);
    // bakiye geçmişine karşı kayıt (geçmiş toplamı güncel bakiyeyle tutarlı kalsın)
    await supabase.from("balance_ledger").insert({ customer_id: sale.customer_id, amount: -bback, reason: "Satış iptal edildi", created_by: user.id });
  }
  const { data: led } = await supabase.from("loyalty_ledger").select("points").eq("sale_id", saleId);
  const back = (led ?? []).reduce((s, l) => s + l.points, 0);
  if (back && sale?.customer_id) {
    const { data: cu } = await supabase.from("customers").select("loyalty_points").eq("id", sale.customer_id).single();
    await supabase.from("customers").update({ loyalty_points: (cu?.loyalty_points ?? 0) - back }).eq("id", sale.customer_id);
    // puan geçmişine karşı kayıt (geçmiş toplamı güncel puanla tutarlı kalsın)
    await supabase.from("loyalty_ledger").insert({ customer_id: sale.customer_id, points: -back, reason: "Satış iptal edildi" });
  }
  // Paket / hediye çeki satışı iptal: paket pasife, kullanılmamış çek silinir
  await supabase.from("customer_packages").update({ is_active: false, notes: "Satış iptal edildi" }).eq("sale_id", saleId);
  const { data: gcs } = await supabase.from("gift_cards").select("id, initial_amount, balance").eq("sale_id", saleId);
  for (const g of gcs ?? []) { if (Number(g.balance) === Number(g.initial_amount)) await supabase.from("gift_cards").delete().eq("id", g.id); else await supabase.from("gift_cards").update({ balance: 0, notes: "Satış iptal edildi" }).eq("id", g.id); }
  await restockSale(saleId);
  const { error } = await supabase.from("sales").delete().eq("id", saleId);
  if (error) return { ok: false as const, error: error.message };
  if (sale?.visit_id) await supabase.from("visits").update({ status: "arrived" }).eq("id", sale.visit_id);
  revalidatePath("/panel/kasa"); revalidatePath("/panel/takvim");
  return { ok: true as const };
}

export async function addExpense(_prev: { error: string }, formData: FormData) {
  const { supabase, user } = await requireOps();
  const amount = Number(String(formData.get("amount") ?? "").replace(",", "."));
  if (!amount || amount <= 0) return { error: (await getT())("Tutar gerekli.") };
  const { error } = await supabase.from("expenses").insert({
    expense_date: String(formData.get("date")),
    category: String(formData.get("category") ?? "genel"),
    description: String(formData.get("description") ?? "").trim(),
    amount,
    method: String(formData.get("method") ?? "cash") as PayMethod,
    staff_id: String(formData.get("staff_id") ?? "") || null,
    created_by: user.id,
  });
  if (error) return { error: error.message };
  revalidatePath("/panel/kasa", "layout");
  return { error: "" };
}

export async function deleteExpense(id: string) {
  const { supabase } = await requireOps();
  await supabase.from("expenses").delete().eq("id", id);
  revalidatePath("/panel/kasa");
}

export async function addPayout(_prev: { error: string }, formData: FormData) {
  const { supabase, user } = await requireManager();
  const amount = Number(String(formData.get("amount") ?? "").replace(",", "."));
  if (!amount) return { error: (await getT())("Tutar gerekli.") };
  const { error } = await supabase.from("staff_payouts").insert({
    staff_id: String(formData.get("staff_id")),
    period_start: String(formData.get("period_start")),
    period_end: String(formData.get("period_end")),
    amount,
    method: String(formData.get("method") ?? "cash") as PayMethod,
    notes: String(formData.get("notes") ?? ""),
    paid_at: String(formData.get("paid_at") || formData.get("period_end")),
    created_by: user.id,
  });
  if (error) return { error: error.message };
  revalidatePath("/panel/kasa");
  return { error: "" };
}

/** Seans paketi satışı: kasa satışı + müşteri paketi */
export async function sellPackage(input: { customerId: string; serviceId: string | null; name: string; sessions: number; price: number; expiresAt: string | null; staffId: string | null; saleDate: string; payments: { method: PayMethod; amount: number; ref?: string }[]; notes?: string }) {
  const { supabase, user } = await requireOps();
  const t = await getT();
  if (!input.name.trim() || input.sessions < 1) return { ok: false as const, error: t("Paket adı ve seans sayısı gerekli.") };
  const paid = input.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  if (Math.abs(paid - input.price) > 0.5) return { ok: false as const, error: t("Ödeme toplamı ({paid}) tutarla ({total}) eşleşmiyor.", { paid, total: input.price }) };
  const { data: sale, error } = await supabase.from("sales").insert({ customer_id: input.customerId, sale_date: input.saleDate, subtotal: input.price, discount: 0, total: input.price, notes: input.notes ?? "Paket satışı", created_by: user.id }).select("id").single();
  if (error || !sale) return { ok: false as const, error: error?.message ?? t("Satış oluşturulamadı") };
  await supabase.from("sale_items").insert({ sale_id: sale.id, kind: "package", name: `${input.name} (${input.sessions} seans)`, staff_id: input.staffId, qty: 1, unit_price: input.price, discount: 0, total: input.price });
  const pays = input.payments.filter((p) => Number(p.amount) > 0).map((p) => ({ sale_id: sale.id, method: p.method, amount: Number(p.amount), ref: String(p.ref ?? "").toUpperCase() }));
  if (pays.length) await supabase.from("sale_payments").insert(pays);
  const { error: e2 } = await supabase.from("customer_packages").insert({ customer_id: input.customerId, service_id: input.serviceId, name: input.name.trim(), total_sessions: input.sessions, price_paid: input.price, purchased_at: input.saleDate, expires_at: input.expiresAt, notes: input.notes ?? "", sale_id: sale.id });
  if (e2) return { ok: false as const, error: e2.message };
  revalidatePath("/panel/kasa"); revalidatePath(`/panel/musteriler/${input.customerId}`);
  return { ok: true as const };
}

export async function adjustPackage(id: string, patch: { used_sessions?: number; is_active?: boolean; expires_at?: string | null; notes?: string }) {
  const { supabase } = await requireOps();
  const { error } = await supabase.from("customer_packages").update(patch).eq("id", id);
  if (error) return { ok: false as const, error: error.message };
  revalidatePath("/panel/musteriler");
  return { ok: true as const };
}

/** Hediye çeki satışı */
export async function sellGiftCard(input: { amount: number; buyerName: string; customerId: string | null; expiresAt: string | null; saleDate: string; payments: { method: PayMethod; amount: number }[]; notes?: string; templateId?: string | null }) {
  const { supabase, user } = await requireOps();
  const t = await getT();
  if (!(input.amount > 0)) return { ok: false as const, error: t("Tutar gerekli.") };
  const paid = input.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  if (Math.abs(paid - input.amount) > 0.5) return { ok: false as const, error: t("Ödeme toplamı ({paid}) tutarla ({total}) eşleşmiyor.", { paid, total: input.amount }) };
  const { data: sale, error } = await supabase.from("sales").insert({ customer_id: input.customerId, sale_date: input.saleDate, subtotal: input.amount, discount: 0, total: input.amount, notes: "Hediye çeki satışı", created_by: user.id }).select("id").single();
  if (error || !sale) return { ok: false as const, error: error?.message ?? t("Satış oluşturulamadı") };
  await supabase.from("sale_items").insert({ sale_id: sale.id, kind: "gift_card", name: "Hediye çeki", staff_id: null, qty: 1, unit_price: input.amount, discount: 0, total: input.amount });
  const pays = input.payments.filter((p) => Number(p.amount) > 0).map((p) => ({ sale_id: sale.id, method: p.method, amount: Number(p.amount) }));
  if (pays.length) await supabase.from("sale_payments").insert(pays);
  // Şablondan satışta bonus: ör. 10.000 ₺ öde, %15 bonusla 11.500 ₺ çek
  let face = input.amount; let templateName = "";
  if (input.templateId) {
    const { data: tpl } = await supabase.from("gift_card_templates").select("name, bonus_percent").eq("id", input.templateId).maybeSingle();
    if (tpl) { face = Math.round(input.amount * (1 + Number(tpl.bonus_percent) / 100) * 100) / 100; templateName = tpl.name; }
  }
  let code = ""; let tries = 0;
  while (tries++ < 5) {
    code = "BB-" + Math.random().toString(36).slice(2, 6).toUpperCase() + "-" + Math.random().toString(36).slice(2, 6).toUpperCase();
    const { error: e } = await supabase.from("gift_cards").insert({ code, initial_amount: face, balance: face, buyer_name: input.buyerName.trim(), customer_id: input.customerId, sale_id: sale.id, expires_at: input.expiresAt, notes: [templateName, input.notes ?? ""].filter(Boolean).join(" · "), template_id: input.templateId ?? null, created_by: user.id });
    if (!e) break; if (tries >= 5) return { ok: false as const, error: e.message };
  }
  revalidatePath("/panel/kasa"); revalidatePath("/panel/kasa/hediye");
  return { ok: true as const, code };
}

export async function adjustPoints(customerId: string, points: number, reason: string) {
  const { supabase } = await requireManager();
  const { data: cu } = await supabase.from("customers").select("loyalty_points").eq("id", customerId).single();
  await supabase.from("loyalty_ledger").insert({ customer_id: customerId, points, reason: reason || "Elle düzeltme" });
  await supabase.from("customers").update({ loyalty_points: (cu?.loyalty_points ?? 0) + points }).eq("id", customerId);
  revalidatePath(`/panel/musteriler/${customerId}`);
  return { ok: true as const };
}

/** Bakiye (balans) yükleme: kasa satışı + müşteri bakiyesi */
export async function topUpBalance(input: { customerId: string; amount: number; saleDate: string; payments: { method: PayMethod; amount: number; ref?: string }[]; notes?: string }) {
  const { supabase, user } = await requireOps();
  const t = await getT();
  if (!(input.amount > 0)) return { ok: false as const, error: t("Tutar gerekli.") };
  const paid = input.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  if (Math.abs(paid - input.amount) > 0.5) return { ok: false as const, error: t("Ödeme toplamı ({paid}) tutarla ({total}) eşleşmiyor.", { paid, total: input.amount }) };
  if (input.payments.some((p) => ["balance", "points", "package"].includes(p.method))) return { ok: false as const, error: t("Bakiye yüklemesi nakit/kart/havale ile yapılır.") };
  const { data: sale, error } = await supabase.from("sales").insert({ customer_id: input.customerId, sale_date: input.saleDate, subtotal: input.amount, discount: 0, total: input.amount, notes: input.notes ?? "Bakiye yükleme", created_by: user.id }).select("id").single();
  if (error || !sale) return { ok: false as const, error: error?.message ?? t("Satış oluşturulamadı") };
  await supabase.from("sale_items").insert({ sale_id: sale.id, kind: "balance", name: "Bakiye yükleme", staff_id: null, qty: 1, unit_price: input.amount, discount: 0, total: input.amount });
  await supabase.from("sale_payments").insert(input.payments.filter((p) => Number(p.amount) > 0).map((p) => ({ sale_id: sale.id, method: p.method, amount: Number(p.amount), ref: String(p.ref ?? "").toUpperCase() })));
  const { data: cb } = await supabase.from("customers").select("balance").eq("id", input.customerId).single();
  await supabase.from("customers").update({ balance: Number(cb?.balance ?? 0) + input.amount }).eq("id", input.customerId);
  await supabase.from("balance_ledger").insert({ customer_id: input.customerId, amount: input.amount, reason: input.notes || "Bakiye yükleme", sale_id: sale.id, created_by: user.id });
  revalidatePath("/panel/kasa"); revalidatePath(`/panel/musteriler/${input.customerId}`);
  return { ok: true as const };
}

export async function adjustBalance(customerId: string, amount: number, reason: string) {
  const { supabase, user } = await requireManager();
  const { data: cb } = await supabase.from("customers").select("balance").eq("id", customerId).single();
  await supabase.from("customers").update({ balance: Number(cb?.balance ?? 0) + amount }).eq("id", customerId);
  await supabase.from("balance_ledger").insert({ customer_id: customerId, amount, reason: reason || "Elle düzeltme", created_by: user.id });
  revalidatePath(`/panel/musteriler/${customerId}`);
  return { ok: true as const };
}

/** Takvimden ödeme almak için tek ziyareti (paketler, bakiye, puan ile) getirir */
export async function loadVisitForClose(visitId: string): Promise<{ ok: true; visit: DayVisit } | { ok: false; error: string }> {
  const { supabase } = await requireOps();
  const t = await getT();
  const { data: v } = await supabase.from("visits").select("visit_date").eq("id", visitId).single();
  if (!v) return { ok: false, error: t("Ziyaret bulunamadı.") };
  const day = await loadKasaDay(supabase, v.visit_date);
  const visit = day.visits.find((x) => x.id === visitId);
  if (!visit) return { ok: false, error: t("Ziyaret bulunamadı.") };
  if (visit.status === "no_show") return { ok: false, error: t("Bu randevu \"Gelmedi\" olarak işaretli. Müşteri geldiyse önce randevunun durumunu değiştirin.") };
  if (visit.sale) return { ok: false, error: t("Bu ziyaretin ödemesi zaten alınmış.") };
  return { ok: true, visit };
}
