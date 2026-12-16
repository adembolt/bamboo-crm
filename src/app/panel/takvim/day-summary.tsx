"use client";
import Link from "next/link";
import { useState } from "react";
import { useT } from "@/lib/i18n/client";
import { money, todayIso } from "@/lib/format";
import type { DaySummaryData } from "@/lib/queries/day-summary";

/* DIKIDI "Сводка за день": sayılar her zaman görünür; para bilgileri yalnız "Tümünü göster" ile açılır.
   Resepsiyondaki ekranı herkes gördüğü için para bölümü her sayfa açılışında kapalı başlar (hatırlanmaz). */
export function DaySummary({ s, canSeeMoney }: { s: DaySummaryData; canSeeMoney: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const show = open && canSeeMoney;
  return (
    <section className="panel grid gap-2" aria-label={t("Günün özeti")}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold">{t("Günün özeti")}{s.date !== todayIso() && <span className="text-xs text-muted font-normal"> · {s.date.split("-").reverse().join(".")}</span>}</h2>
        {canSeeMoney && (
          <button type="button" className="text-xs text-green font-semibold hover:underline" aria-expanded={show} onClick={() => setOpen(!open)}>
            {show ? `${t("Gizle")} ▴` : `${t("Tümünü göster")} ▾`}
          </button>
        )}
      </div>

      {show && (
        <div className="grid gap-1 border-t border-line pt-2">
          <Row strong label={t("Kasaya giren")} value={money(s.money.received)} />
          <Row label={t("Nakit")} value={money(s.money.cash)} accent />
          <Row label={t("Kart ve diğer")} value={money(s.money.cashless)} />
        </div>
      )}

      <div className="grid gap-1 border-t border-line pt-2">
        <Row strong label={t("Randevular")} value={s.visits} />
        {show && <Row label={t("Toplam tutar")} value={money(s.money.bookedTotal)} />}
        <Row label={t("Ödemesi alınan")} value={s.closed} />
      </div>

      <div className="grid gap-1 border-t border-line pt-2">
        <Row strong label={t("Müşteriler")} value={s.customers} />
        <Row label={t("Yeni")} value={s.fresh} />
        <Row label={t("Düzenli")} value={s.regular} />
        <Row label={t("Tekrar gelen")} value={s.repeat} />
      </div>

      <div className="grid gap-1 border-t border-line pt-2">
        <Row strong label={t("Vardiyadaki personel")} value={s.staffOnShift} />
        <Row label={t("Doluluk")} value={`%${s.occupancy}`} />
      </div>

      {show && (
        <div className="grid gap-1 border-t border-line pt-2">
          <Row strong label={t("Satışlar")} value={money(s.money.sales.total)} />
          <Row label={t("Hizmetler")} value={<Qty t={t} b={s.money.sales.services} />} />
          <Row label={t("Ürünler")} value={<Qty t={t} b={s.money.sales.products} />} />
          <Row label={t("Paketler")} value={<Qty t={t} b={s.money.sales.packages} />} />
          {s.money.sales.giftCards.n > 0 && <Row label={t("Hediye çekleri")} value={<Qty t={t} b={s.money.sales.giftCards} />} />}
          <Link className="text-xs text-green font-semibold hover:underline justify-self-end mt-1" href={`/panel/kasa?d=${s.date}`}>{t("Kasaya git →")}</Link>
        </div>
      )}
    </section>
  );
}

function Row({ label, value, strong, accent }: { label: string; value: React.ReactNode; strong?: boolean; accent?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-2 ${strong ? "font-bold" : "text-sm"}`}>
      <span className={strong ? "" : "text-muted"}>{label}</span>
      <span className={`num ${accent ? "text-green font-bold" : ""}`}>{value}</span>
    </div>
  );
}

function Qty({ b, t }: { b: { n: number; sum: number }; t: (s: string, v?: Record<string, string | number>) => string }) {
  return <span className="flex gap-3"><span className="text-muted">{t("{n} adet", { n: b.n })}</span><span>{money(b.sum)}</span></span>;
}
