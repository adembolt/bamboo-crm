import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { PRICE_RULE_COLUMNS, type PriceRule } from "@/lib/flex-price";
import { RulesUI } from "./rules-ui";

export async function generateMetadata() { return { title: (await getT())("Esnek fiyatlar") }; }

/* DIKIDI "Гибкие цены": fiyat sizin takviminize göre değişir — gün, tarih aralığı, saat, hizmet ve uzman bazında */
export default async function FlexPricesPage() {
  const { supabase, profile } = await requireSession();
  const t = await getT();
  const canManage = !!profile && ["owner", "manager"].includes(profile.role);
  const [{ data: rules }, { data: cats }, { data: svcs }, { data: staff }] = await Promise.all([
    supabase.from("price_rules").select(PRICE_RULE_COLUMNS).order("sort_order").order("name"),
    supabase.from("service_categories").select("id, name_tr, sort_order").eq("is_active", true).order("sort_order"),
    supabase.from("services").select("id, category_id, code, name_tr, price").eq("is_active", true).order("sort_order").order("name_tr"),
    supabase.from("staff").select("id, full_name").eq("is_active", true).order("sort_order"),
  ]);
  return (
    <div className="grid gap-4 max-w-4xl">
      <header className="flex items-center gap-3 flex-wrap">
        <Link className="btn ghost sm" href="/panel/ayarlar">‹</Link>
        <h1 className="text-xl font-bold">{t("Esnek fiyatlar")}</h1>
      </header>
      <section className="panel grid sm:grid-cols-3 gap-3 text-sm">
        <div><b>📅 {t("Günler ve tarihler")}</b><p className="text-muted">{t("Hafta sonu, bayram veya seçilen dönem")}</p></div>
        <div><b>🕘 {t("Saat")}</b><p className="text-muted">{t("Sabah, öğle veya akşam saatleri")}</p></div>
        <div><b>💆 {t("Hizmetler ve uzmanlar")}</b><p className="text-muted">{t("Kuralın kimler için geçerli olacağını seçin")}</p></div>
      </section>
      <p className="text-sm text-muted">{t("Kural, randevunun başlangıç saatine göre uygulanır: takvimde yeni randevu açarken, hızlı randevuda ve online randevuda fiyat kendiliğinden değişir. Birden çok kural uyarsa sırası en küçük olan geçerlidir. Elle girilen fiyat ve mevcut randevular değişmez.")}</p>
      <RulesUI rules={(rules ?? []) as unknown as PriceRule[]} categories={cats ?? []} services={svcs ?? []} staff={staff ?? []} canManage={canManage} />
    </div>
  );
}
