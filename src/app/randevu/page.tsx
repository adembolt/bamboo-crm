import type { Metadata } from "next";
import { PRICE_RULE_COLUMNS, type PriceRule } from "@/lib/flex-price";
import { createAdminClient } from "@/lib/supabase/server";
import { normalizeLang, t, LANGS, experienceText } from "@/lib/booking/i18n";
import { serviceLabel, isExtra, isFoot } from "@/lib/booking/service-name";
import { bodyCare, isMassage } from "@/lib/booking/body-care";
import { servicePopularity } from "@/lib/booking/popularity";
import { BookingWizard } from "./booking-wizard";
import { SalonGallery } from "./salon-gallery";
import { FestiveBackdrop, FestiveGreeting } from "@/components/booking-festive";
import { staffPublicName } from "@/lib/format";

// Paylaşım önizlemesi (Instagram / WhatsApp / Facebook bağlantı kartı). Görsel herkese açık funnel adresinden okunur.
const PUBLIC_BASE = "https://imac-imac.tailea0c4e.ts.net:8443";
const OG_IMAGE = `${PUBLIC_BASE}/icons/og-randevu.jpg`;
export const metadata: Metadata = {
  metadataBase: new URL(PUBLIC_BASE),
  title: "Online Randevu · Bamboo Beauty Lifes",
  description: "Marmaris'te lüks güzellik ve spa · Vücut bakımı, cilt bakımı, lazer — saatinizi online seçin",
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    siteName: "Bamboo Beauty Lifes",
    title: "Online Randevu · Bamboo Beauty Lifes",
    description: "Marmaris'te lüks güzellik ve spa · Vücut bakımı, cilt bakımı, lazer — saatinizi online seçin",
    url: `${PUBLIC_BASE}/randevu`,
    images: [{ url: OG_IMAGE, width: 1080, height: 1350, alt: "Bamboo Beauty Lifes · Online Randevu" }],
  },
  twitter: { card: "summary_large_image", title: "Online Randevu · Bamboo Beauty Lifes", images: [OG_IMAGE] },
};

export default async function BookingPage({ searchParams }: PageProps<"/randevu">) {
  const sp = await searchParams;
  const lang = normalizeLang(typeof sp.lang === "string" ? sp.lang : "tr");
  const d = t(lang);
  const db = createAdminClient();

  const today = new Date().toISOString().slice(0, 10);
  const [{ data: settings }, { data: cats }, { data: svcs }, { data: staff }, { data: deals }, { data: priceRules }] = await Promise.all([
    db.from("settings").select("business_name, tagline, online_booking_enabled, whatsapp_number, online_requires_approval, online_max_days_ahead, open_days").eq("id", 1).single(),
    db.from("service_categories").select("id, name_tr, name_en, name_ru, sort_order, color").eq("is_active", true).order("sort_order"),
    db.from("services").select("id, category_id, name_tr, name_en, name_ru, duration_min, price, price_min, session_count").eq("is_active", true).eq("online_visible", true).order("sort_order").order("name_tr"),
    db.from("staff").select("id, full_name, title, title_en, title_ru, experience, languages, photo_url").eq("is_active", true).eq("online_bookable", true).order("sort_order"),
    db.from("deals").select("id, title, description, discount_percent, price, old_price, ends_on").eq("is_published", true).eq("is_archived", false).lte("starts_on", today).or(`ends_on.is.null,ends_on.gte.${today}`).order("created_at", { ascending: false }).limit(5),
    db.from("price_rules").select(PRICE_RULE_COLUMNS).eq("is_active", true).eq("online", true),
  ]);
  // Hangi uzman hangi hizmeti yapıyor: seçilen hizmeti yapmayan uzman listede çıkmasın
  const { data: ssRows } = await db.from("staff_services").select("staff_id, service_id").in("staff_id", (staff ?? []).map((s) => s.id));
  const staffForService: Record<string, string[]> = {};
  for (const r of ssRows ?? []) (staffForService[r.service_id] ??= []).push(r.staff_id);

  // Sıra: önce kampanyalar, sonra en çok tercih edilenler; söküm/krem gibi ek işlemler en sonda
  const pop = await servicePopularity();
  const services = (svcs ?? [])
    .map(({ name_tr, name_en, name_ru, ...s }) => {
      const names = { name_tr, name_en, name_ru };
      const l = serviceLabel(names, lang);
      return { ...s, name: l.name, campaign: l.campaign, search: isFoot(names) ? LANGS.map((x) => serviceLabel(names, x).name).join(" ") : `${l.name} ${bodyCare(name_tr, "tr")} ${bodyCare(name_en, "en")} ${bodyCare(name_ru, "ru")}`, body: isMassage(`${name_tr} ${name_en} ${name_ru}`), rank: l.campaign ? 0 : isExtra(names) ? 2 : 1 };
    })
    .sort((a, b) => a.rank - b.rank || (pop[b.id] ?? 0) - (pop[a.id] ?? 0))
    .map((s) => ({ id: s.id, category_id: s.category_id, name: s.name, campaign: s.campaign, search: s.search, body: s.body, duration_min: s.duration_min, price: s.price, price_min: s.price_min, session_count: s.session_count }));
  const team = (staff ?? []).map((s) => ({ id: s.id, name: staffPublicName(s.full_name), experience: experienceText(s.experience, lang), title: lang === "ru" && /массажист/i.test(s.title_ru) ? "Специалист по уходу за телом" : bodyCare((lang === "en" ? s.title_en : lang === "ru" ? s.title_ru : "") || s.title, lang), languages: s.languages, photo: s.photo_url ? `/api/booking/photo/${s.id}?v=${s.photo_url.match(/(\d+)\.jpg$/)?.[1] ?? "1"}` : null }));

  const usedCatIds = new Set((svcs ?? []).map((s) => s.category_id));
  const categories = (cats ?? []).filter((c) => usedCatIds.has(c.id)).map((c) => ({ ...c, name_tr: bodyCare(c.name_tr, "tr"), name_en: bodyCare(c.name_en, "en"), name_ru: bodyCare(c.name_ru, "ru") }));
  const wa = settings?.whatsapp_number?.replace(/\D/g, "") ?? "";

  return (
    <main className="rv-page flex-1 px-4 py-6 md:py-10" lang={lang}>
      <FestiveBackdrop />
      <div className="max-w-2xl mx-auto grid gap-5">
        <header className="rv-hero">
          <SalonGallery lang={lang} />
          <nav className="rv-lang" aria-label="Language">
            {LANGS.map((l) => (
              <a key={l} href={`/randevu?lang=${l}`} aria-current={l === lang ? "page" : undefined}>{l}</a>
            ))}
          </nav>
          <div className="rv-hero-text">
            <h1>{d.title}</h1>
            <p>{d.heroText}</p>
            <span>{settings?.business_name ?? "Bamboo Beauty Lifes"} · Marmaris</span>
          </div>
        </header>

        <FestiveGreeting lang={lang} />

        {(deals ?? []).length > 0 && (
          <section className="grid gap-2" aria-label="Kampanyalar">
            {(deals ?? []).map((x) => (
              <div key={x.id} className="rounded-2xl border border-gold bg-gold-soft px-4 py-3 grid gap-0.5">
                <b>✨ {bodyCare(x.title, "tr")}</b>
                {x.description && <span className="text-sm">{bodyCare(x.description, "tr")}</span>}
                <span className="text-sm font-semibold">
                  {x.discount_percent ? `%${Number(x.discount_percent)} ` : ""}
                  {x.price ? <>{x.old_price ? <s className="text-muted mr-1">{Number(x.old_price).toLocaleString("tr-TR")} ₺</s> : null}{Number(x.price).toLocaleString("tr-TR")} ₺</> : null}
                  {x.ends_on ? <span className="text-xs text-muted font-normal"> · {x.ends_on.split("-").reverse().join(".")}</span> : null}
                </span>
              </div>
            ))}
          </section>
        )}

        {!settings?.online_booking_enabled || !(svcs ?? []).length ? (
          <div className="panel grid gap-3">
            <p>{d.closed}</p>
            {wa && <a className="btn w-max" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">{d.whatsapp}</a>}
          </div>
        ) : (
          <BookingWizard
            lang={lang}
            categories={categories}
            services={services}
            staffForService={staffForService}
            staff={team}
            requiresApproval={settings.online_requires_approval}
            maxDaysAhead={settings.online_max_days_ahead}
            openDays={settings.open_days}
            whatsapp={wa}
            priceRules={(priceRules ?? []) as unknown as PriceRule[]}
          />
        )}
        <p className="text-center text-xs text-muted">© {new Date().getFullYear()} Bamboo Beauty Lifes · Marmaris</p>
      </div>
    </main>
  );
}
