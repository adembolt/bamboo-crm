import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { money, fmtDate } from "@/lib/format";
import { GiftCardForm } from "./gift-form";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() { return { title: (await getT())("Hediye çekleri") }; }

export default async function GiftCardsPage() {
  const { supabase, profile } = await requireSession();
  const t = await getT();
  const canWrite = !!profile && ["owner", "manager", "reception"].includes(profile.role);
  const { data: tpls } = await supabase.from("gift_card_templates").select("id, name, usage, amount, open_amount, valid_days, bonus_percent, sale_from, sale_to").eq("is_active", true).order("amount");
  const today = new Date().toISOString().slice(0, 10);
  const templates = (tpls ?? []).filter((x) => (!x.sale_from || x.sale_from <= today) && (!x.sale_to || x.sale_to >= today)).map((x) => ({ ...x, amount: Number(x.amount), bonus_percent: Number(x.bonus_percent) }));
  const { data: cards } = await supabase.from("gift_cards").select("*, customer:customers(first_name, last_name), uses:gift_card_uses(amount, created_at, sale_id)").order("created_at", { ascending: false }).limit(200);
  const list = cards ?? [];
  const open = list.filter((c) => Number(c.balance) > 0);
  const outstanding = open.reduce((a, c) => a + Number(c.balance), 0);
  // Kampanya özetleri: verilen, kullanılan, getirdiği satış
  const campIds = list.filter((c) => c.campaign).flatMap((c) => (c.uses ?? []).map((u: { sale_id: string | null }) => u.sale_id)).filter(Boolean) as string[];
  const { data: campSales } = campIds.length ? await supabase.from("sales").select("id, total").in("id", campIds) : { data: [] as { id: string; total: number }[] };
  const saleTotal = new Map((campSales ?? []).map((x) => [x.id, Number(x.total)]));
  const camps = [...new Set(list.map((c) => c.campaign).filter(Boolean))].map((name) => {
    const cs = list.filter((c) => c.campaign === name);
    const used = cs.filter((c) => (c.uses ?? []).length);
    const revenue = used.flatMap((c) => c.uses ?? []).reduce((a: number, u: { sale_id: string | null }) => a + (u.sale_id ? saleTotal.get(u.sale_id) ?? 0 : 0), 0);
    const given = used.flatMap((c) => c.uses ?? []).reduce((a: number, u: { amount: number }) => a + Number(u.amount), 0);
    return { name: name as string, count: cs.length, used: used.length, revenue, given };
  });
  return (
    <div className="grid gap-4">
      <header className="flex items-center gap-3 flex-wrap">
        <Link className="btn ghost sm" href="/panel/kasa">‹</Link>
        <h1 className="text-xl font-bold">{t("Hediye çekleri")}</h1>
        <span className="text-sm text-muted">{t("{n} açık çek · bakiye toplamı", { n: open.length })} <b className="text-ink">{money(outstanding)}</b></span>
      </header>
      {camps.map((k) => (
        <section key={k.name} className="panel grid gap-1">
          <b>🎁 {k.name}</b>
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <span>{t("Verilen çek")}: <b>{k.count}</b></span>
            <span>{t("Kullanılan")}: <b>{k.used}</b>{k.count ? ` (%${Math.round(k.used / k.count * 100)})` : ""}</span>
            <span>{t("Getirdiği satış")}: <b>{money(k.revenue)}</b></span>
            <span>{t("Çekle düşülen")}: <b>{money(k.given)}</b></span>
          </div>
        </section>
      ))}
      {canWrite && <GiftCardForm templates={templates} />}
      <section className="panel overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead className="text-[11px] uppercase tracking-wide text-muted bg-sunk"><tr><th className="text-left px-3 py-2">{t("Kod")}</th><th className="text-left px-3 py-2">{t("Alan / müşteri")}</th><th className="text-right px-3 py-2">{t("Tutar")}</th><th className="text-right px-3 py-2">{t("Bakiye")}</th><th className="text-left px-3 py-2">{t("Satış")}</th><th className="text-left px-3 py-2">{t("Son kullanma")}</th><th className="text-left px-3 py-2">{t("Kullanım")}</th><th className="text-left px-3 py-2">{t("Kampanya / şart")}</th></tr></thead>
          <tbody className="divide-y divide-line">
            {list.map((c) => (
              <tr key={c.id} className={Number(c.balance) > 0 ? "" : "opacity-50"}>
                <td className="px-3 py-2 font-mono font-semibold">{c.code}</td>
                <td className="px-3 py-2">{c.buyer_name || "—"}{c.customer ? <span className="text-muted"> · {c.customer.first_name} {c.customer.last_name}</span> : null}</td>
                <td className="px-3 py-2 text-right num">{money(c.initial_amount)}</td>
                <td className="px-3 py-2 text-right num font-bold">{money(c.balance)}</td>
                <td className="px-3 py-2">{fmtDate(c.created_at)}</td>
                <td className="px-3 py-2">{c.expires_at ? fmtDate(c.expires_at) : "—"}</td>
                <td className="px-3 py-2 text-xs text-muted">{(c.uses ?? []).map((u) => `${fmtDate(u.created_at)} ${money(u.amount)}`).join(", ") || "—"}</td>
                <td className="px-3 py-2 text-xs">{c.campaign ? <>{c.campaign}{c.min_spend ? <span className="text-muted"> · {t("en az")} {money(c.min_spend)}</span> : null}{c.single_use ? <span className="text-muted"> · {t("tek kullanım")}</span> : null}</> : "—"}</td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={8} className="px-3 py-4 text-muted">{t("Henüz hediye çeki satılmadı.")}</td></tr>}
          </tbody>
        </table>
      </section>
      <p className="text-xs text-muted">{t("Çek, kasada “Ödeme al” ekranında ödeme yöntemi olarak {method} seçilip kod girilerek kullanılır; kalan bakiye çekte durur.").split("{method}").flatMap((part, i) => i ? [<b key={i}>{t("Hediye çeki")}</b>, part] : [part])}</p>
    </div>
  );
}
