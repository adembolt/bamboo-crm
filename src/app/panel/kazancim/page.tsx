import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { computePayroll } from "@/lib/payroll";
import { money, todayIso, fmtDate } from "@/lib/format";
import { readPeriod } from "@/lib/period";
import { PeriodBar } from "@/components/period-bar";

export async function generateMetadata() { return { title: (await getT())("Kazancım") }; }

const METHOD: Record<string, string> = { cash: "Nakit", card: "Kart", transfer: "Havale", online: "Online", package: "Paket", gift_card: "Hediye çeki", points: "Puan", balance: "Bakiye", other: "Diğer" };

/* Personelin kendi kazancı: veritabanı yalnız kendi satışlarını açar (RLS), hesap bordro ile aynı motordan */
export default async function MyEarningsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase, profile } = await requireSession();
  if (!profile?.staff_id) redirect("/panel");
  const staffId = profile.staff_id;
  const t = await getT();
  const period = readPeriod(sp, "month");
  const to = period.to > todayIso() ? todayIso() : period.to;
  const [pay, { data: scheme }, { data: sales }] = await Promise.all([
    period.from <= to ? computePayroll(supabase, period.from, to) : Promise.resolve(new Map()),
    supabase.from("staff_pay_schemes").select("model, monthly_rent, rent_due_day, notes").eq("staff_id", staffId).lte("valid_from", to).order("valid_from", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("sales").select("id, sale_date, total, customer:customers(first_name, last_name), items:sale_items(name, kind, total, staff_id), payments:sale_payments(method, amount)")
      .gte("sale_date", period.from).lte("sale_date", to).order("sale_date", { ascending: false }).limit(500),
  ]);
  const p = pay.get(staffId);
  const tenant = scheme?.model === "tenant";
  type Row = { id: string; sale_date: string; total: number; customer: { first_name: string; last_name: string } | null; items: { name: string; kind: string; total: number; staff_id: string | null }[]; payments: { method: string; amount: number }[] };
  const rows = ((sales ?? []) as unknown as Row[]).map((s) => {
    const mine = s.items.filter((i) => i.staff_id === staffId);
    return { ...s, mine, mineTotal: mine.reduce((a, i) => a + Number(i.total), 0) };
  }).filter((r) => r.mine.length);
  const months = tenant && period.p === "month" ? 1 : 0;
  const rent = months ? Number(scheme?.monthly_rent ?? 0) : 0;
  const line = (label: string, v: number, strong = false, sign = "") => (
    <div className={`flex justify-between gap-3 ${strong ? "font-bold border-t border-line pt-1.5" : ""}`}><span className={strong ? "" : "text-muted"}>{label}</span><span className="num">{sign}{money(v)}</span></div>
  );
  return (
    <div className="grid gap-4 max-w-3xl">
      <header><h1 className="text-xl font-bold">{t("Kazancım")}</h1><p className="text-sm text-muted">{profile.full_name}</p></header>
      <PeriodBar base="/panel/kazancim" period={period} />
      {p ? <section className="panel grid gap-1.5 text-sm">
        {tenant ? <>
          {line(t("Hizmet cirom"), p.tenantRevenue)}
          {line(t("Bunun kartla salonun POS'una gelen kısmı"), p.tenantCard)}
          {line(t("Kart kesintisi payım (POS + KDV)"), p.tenantCardCost, false, "−")}
          {line(t("Salonun bana ödeyeceği kart tutarı"), p.tenantCard - p.tenantCardCost, true)}
          {line(t("Ürün satışım"), p.productSales)}
          {line(t("Ürün kârından payım"), p.own)}
          {rent > 0 && line(t("Aylık kira (her ayın {d}'i)", { d: Number(scheme?.rent_due_day ?? 15) }), rent, false, "−")}
        </> : <>
          {line(t("Hizmet satışım"), p.serviceSales)}
          {line(t("Ürün satışım"), p.productSales)}
          {line(t("Hak edişim"), p.total, true)}
        </>}
      </section> : <p className="text-muted">{t("Bu dönemde kayıt yok.")}</p>}
      <section className="panel p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-xs text-muted border-b border-line"><th className="text-left p-2">{t("Tarih")}</th><th className="text-left p-2">{t("Müşteri")}</th><th className="text-left p-2">{t("Hizmet / ürün")}</th><th className="text-left p-2">{t("Ödeme")}</th><th className="text-right p-2">{t("Tutar")}</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-line align-top">
                <td className="p-2 whitespace-nowrap">{fmtDate(r.sale_date)}</td>
                <td className="p-2">{r.customer ? `${r.customer.first_name} ${r.customer.last_name}`.trim() : "—"}</td>
                <td className="p-2">{r.mine.map((i) => i.name).join(", ")}</td>
                <td className="p-2 whitespace-nowrap">{r.payments.map((x) => t(METHOD[x.method] ?? x.method)).join(" + ")}</td>
                <td className="p-2 text-right num">{money(r.mineTotal)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={5} className="p-3 text-muted">{t("Bu dönemde satış yok.")}</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
