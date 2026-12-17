import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { fullName, initials, fmtDate, fmtTime, money } from "@/lib/format";
import { CustomerEditForm } from "./edit-form";
import type { Customer } from "@/lib/database.types";
import { PackagePanel, BalancePanel } from "./package-sale";
import { getT } from "@/lib/i18n/server";
import { NotesPanel, PhotoPanel } from "./extras";
import { FormsPanel } from "./forms-panel";
import { ReferrerPanel } from "./referrer";

const VISIT_STATUS: Record<string, string> = { pending: "Onay bekliyor", confirmed: "Onaylı", arrived: "Geldi", completed: "Tamamlandı", no_show: "Gelmedi", cancelled: "İptal" };

export default async function CustomerPage({ params }: PageProps<"/panel/musteriler/[id]">) {
  const { id } = await params;
  const { supabase, profile } = await requireSession();
  const t = await getT();
  const canWrite = !!profile && ["owner", "manager", "reception"].includes(profile.role);
  const isManager = !!profile && ["owner", "manager"].includes(profile.role);

  const [{ data: c }, { data: visits }, { data: packages }, { data: services }, { data: staff }, { data: settings }, { data: ledger }, { data: bledger }, { data: notes }, { data: photos }, { data: vfiles }, { data: revs }, { data: cforms }, { data: csess }, { data: cguides }, { data: ptpls }, { data: refOffer }, { count: invitedCount }] = await Promise.all([
    supabase.from("customers").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("visits")
      .select("id, visit_date, status, discount_percent, notes, items:visit_items(id, service_name, starts_at, ends_at, price, discount, status, staff:staff!visit_items_staff_id_fkey(full_name))")
      .eq("customer_id", id)
      .order("visit_date", { ascending: false })
      .limit(60),
    supabase.from("customer_packages").select("*").eq("customer_id", id).order("purchased_at", { ascending: false }),
    supabase.from("services").select("id, name_tr, price, session_count, kind").eq("is_active", true).order("sort_order"),
    supabase.from("staff").select("id, full_name").eq("is_active", true).order("sort_order"),
    supabase.from("settings").select("package_default_months, loyalty_earn_percent").eq("id", 1).single(),
    supabase.from("loyalty_ledger").select("points, reason, created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(8),
    supabase.from("balance_ledger").select("amount, reason, created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(8),
    supabase.from("customer_notes").select("id, body, created_at, author:profiles(full_name)").eq("customer_id", id).order("created_at", { ascending: false }).limit(50),
    supabase.from("customer_photos").select("id, storage_path, kind, caption, taken_at").eq("customer_id", id).order("taken_at", { ascending: false }).limit(60),
    supabase.from("visit_files").select("id, storage_path, mime, file_name, created_at").eq("customer_id", id).like("mime", "image/%").order("created_at", { ascending: false }).limit(40),
    supabase.from("reviews").select("id, rating, body, source, created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(10),
    supabase.from("client_forms").select("id, form_key, form_date, status, flags, staff_name, signed_at, visit_id, created_at").eq("customer_id", id).order("form_date", { ascending: false }).order("created_at", { ascending: false }).limit(100),
    supabase.from("client_sessions").select("id, kind, session_date, fields, staff_name").eq("customer_id", id).order("session_date").limit(300),
    supabase.from("care_guides_given").select("id, guide_key, given_at").eq("customer_id", id).order("given_at", { ascending: false }).limit(30),
    supabase.from("package_templates").select("id, name, service_id, sessions, price, valid_days, description").eq("is_active", true).order("sort_order"),
    supabase.from("referral_offers").select("invitee_discount").eq("is_active", true).order("created_at").limit(1).maybeSingle(),
    supabase.from("customers").select("id", { count: "exact", head: true }).eq("referred_by", id),
  ]);
  // müşterinin aldığı ürünler (krem, ev bakım ürünleri)
  const { data: boughtRaw } = await supabase.from("sale_items").select("id, name, qty, total, sale:sales!inner(sale_date, customer_id)").eq("kind", "product").eq("sale.customer_id", id).limit(200);
  const bought = (boughtRaw ?? []).map((b) => ({ id: b.id, name: b.name, qty: Number(b.qty), total: Number(b.total), date: (Array.isArray(b.sale) ? b.sale[0] : b.sale)?.sale_date ?? "" })).sort((a, b) => b.date.localeCompare(a.date));
  if (!c) notFound();
  // fotoğraflar için geçici imzalı bağlantılar (özel depolama)
  const [ph, vf] = await Promise.all([
    (photos ?? []).length ? supabase.storage.from("customer-photos").createSignedUrls((photos ?? []).map((p) => p.storage_path), 3600) : Promise.resolve({ data: [] }),
    (vfiles ?? []).length ? supabase.storage.from("visit-files").createSignedUrls((vfiles ?? []).map((p) => p.storage_path), 3600) : Promise.resolve({ data: [] }),
  ]);
  const gallery = [
    ...(photos ?? []).map((p, i) => ({ id: p.id, url: ph.data?.[i]?.signedUrl ?? "", kind: p.kind as "before" | "after" | "other", caption: p.caption, taken_at: p.taken_at, source: "photo" as const })),
    ...(vfiles ?? []).map((f, i) => ({ id: f.id, url: vf.data?.[i]?.signedUrl ?? "", kind: "other" as const, caption: f.file_name, taken_at: f.created_at.slice(0, 10), source: "visit" as const })),
  ].filter((p) => p.url).sort((a, b) => b.taken_at.localeCompare(a.taken_at));
  const customer = c as Customer;
  const { data: referrer } = customer.referred_by ? await supabase.from("customers").select("id, first_name, last_name, phone").eq("id", customer.referred_by).maybeSingle() : { data: null };
  const me = profile?.staff_id ? staff?.find((x) => x.id === profile.staff_id)?.full_name ?? "" : "";

  type V = NonNullable<typeof visits>[number];
  const vis = (visits ?? []) as V[];
  const totals = vis.filter((v) => v.status === "completed").map((v) => {
    const sub = v.items.filter((i) => i.status !== "cancelled").reduce((s, i) => s + Number(i.price) - Number(i.discount), 0);
    return Math.round(sub * (1 - Number(v.discount_percent) / 100));
  });
  const spent = totals.reduce((a, b) => a + b, 0);
  const lastVisit = vis.find((v) => v.status === "completed")?.visit_date;

  return (
    <div className="grid gap-4">
      <header className="flex items-center gap-3 flex-wrap">
        <Link href="/panel/musteriler" className="btn ghost sm">‹</Link>
        <span className="w-12 h-12 rounded-full bg-green-soft text-green grid place-items-center font-bold">{initials(customer.first_name, customer.last_name)}</span>
        <div className="min-w-0">
          <h1 className="text-xl font-bold">{fullName(customer)}</h1>
          <p className="text-sm text-muted">{customer.phone || t("telefon yok")}{customer.email ? ` · ${customer.email}` : ""}</p>
          {(customer.health_flags ?? []).length > 0 && <p className="text-xs text-warn font-semibold">⚠ {customer.health_flags.join(" · ")}</p>}
        </div>
        <div className="ml-auto flex gap-2 flex-wrap">
          {customer.phone && <a className="btn ghost sm" href={`https://wa.me/${customer.phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer">WhatsApp</a>}
          <Link className="btn sm" href={`/panel/takvim`}>{t("Randevu ver")}</Link>
        </div>
      </header>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label={t("Ziyaret")} value={String(totals.length)} />
        <Stat label={t("Toplam harcama")} value={money(spent)} />
        <Stat label={t("Ortalama fiş")} value={totals.length ? money(spent / totals.length) : "—"} />
        <Stat label={t("Son ziyaret")} value={lastVisit ? fmtDate(lastVisit) : "—"} />
      </div>

      <div className="grid md:grid-cols-[1fr_1.2fr] gap-4 items-start">
        <div className="grid gap-4">
        <FormsPanel customerId={id} phone={customer.phone} firstName={customer.first_name} locale={customer.locale} flags={customer.health_flags ?? []}
          forms={(cforms ?? []).map((f) => ({ id: f.id, form_key: f.form_key, form_date: f.form_date, status: f.status, flags: f.flags ?? [], staff_name: f.staff_name, signed: !!f.signed_at, visit_id: f.visit_id }))}
          sessions={(csess ?? []).map((x) => ({ ...x, fields: (x.fields ?? {}) as Record<string, string> }))} guides={cguides ?? []}
          staffNames={(staff ?? []).map((x) => x.full_name)} me={me} canDeleteSessions={canWrite} />
        <section className="panel grid gap-3">
          <h2 className="text-lg font-bold">{t("Müşteri kartı")}</h2>
          <CustomerEditForm customer={customer} canWrite={canWrite} staff={staff ?? []} />
        </section>
        <ReferrerPanel customerId={id} referrer={referrer} invitedCount={invitedCount ?? 0} discount={Number(refOffer?.invitee_discount ?? 0)} canWrite={canWrite} />
        <NotesPanel customerId={id} canWrite={canWrite} legacy={customer.notes} notes={(notes ?? []).map((n) => ({ id: n.id, body: n.body, created_at: n.created_at, author: (n.author as { full_name: string } | null)?.full_name ?? null }))} />
        <PhotoPanel customerId={id} canWrite={canWrite} photos={gallery} />
        {(revs ?? []).length > 0 && (
          <section className="panel grid gap-1">
            <h2 className="font-bold">{t("Değerlendirmeleri")}</h2>
            {(revs ?? []).map((r) => <div key={r.id} className="text-sm"><span className="text-warn">{"★".repeat(r.rating)}</span> <span className="text-muted text-xs">{fmtDate(r.created_at)} · {r.source === "dikidi" ? "DIKIDI" : t("Salon")}</span>{r.body ? <p className="text-sm">{r.body}</p> : null}</div>)}
          </section>
        )}
        </div>

        <div className="grid gap-4">
          <BalancePanel customerId={id} balance={Number(customer.balance)} canWrite={canWrite} isManager={isManager} ledger={(bledger ?? []).map((l) => ({ ...l, amount: Number(l.amount) }))} />
          <PackagePanel customerId={id} packages={(packages ?? []).map((p) => ({ ...p, price_paid: Number(p.price_paid) }))} services={(services ?? []).map((s) => ({ ...s, price: Number(s.price) }))} staff={staff ?? []} defaultMonths={settings?.package_default_months ?? 6} canWrite={canWrite} isManager={isManager} points={customer.loyalty_points} templates={(ptpls ?? []).map((x) => ({ ...x, price: Number(x.price) }))} />
          {ledger && ledger.length > 0 && (
            <section className="panel grid gap-1">
              <h2 className="font-bold">{t("Puan hareketleri")}</h2>
              {ledger.map((l, i) => <div key={i} className="text-sm grid grid-cols-[auto_1fr_auto] gap-2"><span className="num text-muted">{fmtDate(l.created_at)}</span><span className="truncate">{l.reason}</span><span className={`num font-semibold ${l.points > 0 ? "text-good" : "text-bad"}`}>{l.points > 0 ? "+" : ""}{l.points}</span></div>)}
            </section>
          )}
          <section className="panel grid gap-2">
            <h2 className="text-lg font-bold">{t("Aldığı ürünler")}</h2>
            {!bought.length && <p className="text-sm text-muted">{t("Henüz ürün almadı.")}</p>}
            {bought.map((b) => (
              <div key={b.id} className="text-sm grid grid-cols-[auto_1fr_auto_auto] gap-3"><span className="num text-muted">{fmtDate(b.date)}</span><span className="truncate">{b.name}</span><span className="num text-muted">× {b.qty}</span><span className="num">{money(b.total)}</span></div>
            ))}
          </section>
          <section className="panel grid gap-2">
            <h2 className="text-lg font-bold">{t("Ziyaret geçmişi")}</h2>
            {!vis.length && <p className="text-sm text-muted">{t("Henüz ziyaret yok.")}</p>}
            {vis.map((v) => {
              const items = [...v.items].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
              const sub = items.filter((i) => i.status !== "cancelled").reduce((s, i) => s + Number(i.price) - Number(i.discount), 0);
              return (
                <div key={v.id} className="rounded-xl border border-line px-3 py-2 grid gap-1">
                  <div className="flex items-center gap-2">
                    <Link href={`/panel/takvim?d=${v.visit_date}`} className="font-bold hover:underline">{fmtDate(v.visit_date)}</Link>
                    <span className={`pill ${v.status === "completed" ? "good" : v.status === "no_show" || v.status === "cancelled" ? "bad" : ""}`}>{t(VISIT_STATUS[v.status] ?? v.status)}</span>
                    <span className="ml-auto num font-bold">{money(Math.round(sub * (1 - Number(v.discount_percent) / 100)))}</span>
                  </div>
                  {items.map((i) => (
                    <div key={i.id} className={`text-sm grid grid-cols-[auto_1fr_auto] gap-2 ${i.status === "cancelled" && v.status !== "cancelled" ? "text-muted line-through" : ""}`} title={i.status === "cancelled" ? t("İptal") : undefined}><span className="num text-muted">{fmtTime(i.starts_at)}</span><span className="truncate">{i.service_name} <span className="text-muted">· {i.staff?.full_name ?? "—"}</span></span><span className="num">{money(Number(i.price) - Number(i.discount))}</span></div>
                  ))}
                  {v.notes && <p className="text-xs text-muted">{v.notes}</p>}
                </div>
              );
            })}
          </section>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl bg-surface border border-line p-3"><span className="text-xs font-semibold text-muted block">{label}</span><b className="font-display text-xl num">{value}</b></div>;
}
