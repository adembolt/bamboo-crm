"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { Modal } from "@/components/modal";
import { money, fmtDate, todayIso } from "@/lib/format";
import { applyRule, ruleEffect, type PriceRule } from "@/lib/flex-price";
import { saveRule, toggleRule, deleteRule, type RuleInput } from "./actions";

type Cat = { id: string; name_tr: string; sort_order: number };
type Svc = { id: string; category_id: string | null; code: string | null; name_tr: string; price: number };
type StaffLite = { id: string; full_name: string };

const DAY = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const PRESETS: { l: string; a: string; b: string }[] = [{ l: "Sabah", a: "09:00", b: "12:00" }, { l: "Öğle", a: "12:00", b: "17:00" }, { l: "Akşam", a: "17:00", b: "21:00" }];
type Dir = "down" | "up" | "fixed";
type Unit = "pct" | "try";
type Form = Omit<RuleInput, "mode" | "value"> & { dir: Dir; unit: Unit; amount: string };

const hm = (s: string | null) => (s ? s.slice(0, 5) : "");
function toForm(r: PriceRule | null): Form {
  if (!r) return { id: null, name: "", is_active: true, days: [], date_from: "", date_to: "", time_from: "", time_to: "", service_ids: [], staff_ids: [], online: true, sort_order: 100, dir: "down", unit: "pct", amount: "10" };
  const v = Number(r.value);
  return {
    id: r.id, name: r.name, is_active: r.is_active, days: r.days ?? [], date_from: r.date_from ?? "", date_to: r.date_to ?? "",
    time_from: hm(r.time_from), time_to: hm(r.time_to), service_ids: r.service_ids ?? [], staff_ids: r.staff_ids ?? [], online: r.online, sort_order: r.sort_order,
    dir: r.mode === "fixed" ? "fixed" : v < 0 ? "down" : "up", unit: r.mode === "amount" ? "try" : "pct", amount: String(Math.abs(v)),
  };
}
function toInput(f: Form): RuleInput {
  const n = Number(String(f.amount).replace(",", ".")) || 0;
  const mode = f.dir === "fixed" ? "fixed" : f.unit === "pct" ? "percent" : "amount";
  return { id: f.id, name: f.name, is_active: f.is_active, days: f.days, date_from: f.date_from, date_to: f.date_to, time_from: f.time_from, time_to: f.time_to, service_ids: f.service_ids, staff_ids: f.staff_ids, online: f.online, sort_order: f.sort_order, mode, value: f.dir === "down" ? -Math.abs(n) : Math.abs(n) };
}

export function RulesUI({ rules, categories, services, staff, canManage }: { rules: PriceRule[]; categories: Cat[]; services: Svc[]; staff: StaffLite[]; canManage: boolean }) {
  const t = useT();
  const router = useRouter();
  const [f, setF] = useState<Form | null>(null);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const svcName = (id: string) => services.find((s) => s.id === id)?.name_tr ?? "?";
  const staffName = (id: string) => staff.find((s) => s.id === id)?.full_name ?? "?";
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => { setErr(""); start(async () => { const r = await fn(); if (!r.ok) setErr(r.error ?? t("Hata")); else { after?.(); router.refresh(); } }); };

  const today = todayIso();
  const summary = (r: PriceRule) => {
    const parts: string[] = [];
    parts.push(r.days?.length ? r.days.map((d) => t(DAY[d - 1])).join(", ") : t("Her gün"));
    if (r.date_from || r.date_to) parts.push(`${r.date_from ? fmtDate(r.date_from) : "…"} – ${r.date_to ? fmtDate(r.date_to) : "…"}`);
    parts.push(r.time_from ? `${hm(r.time_from)}–${hm(r.time_to)}` : t("tüm gün"));
    parts.push(r.service_ids?.length ? t("{n} hizmet", { n: r.service_ids.length }) : t("tüm hizmetler"));
    parts.push(r.staff_ids?.length ? r.staff_ids.map(staffName).join(", ") : t("tüm uzmanlar"));
    return parts.join(" · ");
  };

  return (
    <div className="grid gap-3">
      {err && !f && <p className="pill bad">{err}</p>}
      {rules.map((r) => {
        const expired = !!r.date_to && r.date_to < today;
        return (
          <section key={r.id} className={`panel grid gap-1 ${r.is_active && !expired ? "" : "opacity-60"}`}>
            <div className="flex items-center gap-2 flex-wrap">
              <b>{r.name}</b>
              <span className={`pill text-[11px] ${Number(r.value) < 0 ? "good" : r.mode === "fixed" ? "" : "warn"}`}>{ruleEffect(r, t)}</span>
              {!r.online && <span className="pill text-[10px]">{t("online'da değil")}</span>}
              {expired && <span className="pill text-[10px] bad">{t("süresi doldu")}</span>}
              {!r.is_active && <span className="pill text-[10px]">{t("kapalı")}</span>}
              {canManage && <span className="ml-auto flex gap-1">
                <button type="button" className="btn ghost sm" disabled={pending} onClick={() => run(() => toggleRule(r.id, !r.is_active))}>{r.is_active ? t("Kapat") : t("Aç")}</button>
                <button type="button" className="btn ghost sm" onClick={() => { setErr(""); setF(toForm(r)); }}>{t("Düzenle")}</button>
                {confirmDel === r.id
                  ? <button type="button" className="btn ghost sm text-bad" disabled={pending} onClick={() => run(() => deleteRule(r.id), () => setConfirmDel(null))}>{t("Evet, sil")}</button>
                  : <button type="button" className="btn ghost sm text-bad" onClick={() => setConfirmDel(r.id)}>{t("Sil")}</button>}
              </span>}
            </div>
            <p className="text-xs text-muted">{summary(r)}{r.sort_order !== 100 ? ` · ${t("sıra")} ${r.sort_order}` : ""}</p>
            {r.service_ids?.length > 0 && r.service_ids.length <= 4 && <p className="text-xs text-muted">{r.service_ids.map(svcName).join(" · ")}</p>}
          </section>
        );
      })}
      {!rules.length && (
        <section className="panel grid gap-2 text-sm">
          <b>{t("Henüz kural yok.")}</b>
          <span className="text-muted">{t("Örnekler: hafta içi 10:00–13:00 arası masajlarda %15 indirim · Cumartesi akşam +%10 · 24–31 Aralık bayram fiyatı.")}</span>
        </section>
      )}
      {canManage && <button type="button" className="btn sm justify-self-start" onClick={() => { setErr(""); setF(toForm(null)); }}>+ {t("Kural oluştur")}</button>}
      {f && <RuleEditor f={f} setF={setF} categories={categories} services={services} staff={staff} err={err} pending={pending}
        onSave={() => run(() => saveRule(toInput(f)), () => setF(null))} onClose={() => setF(null)} />}
    </div>
  );
}

function RuleEditor({ f, setF, categories, services, staff, err, pending, onSave, onClose }: { f: Form; setF: (f: Form) => void; categories: Cat[]; services: Svc[]; staff: StaffLite[]; err: string; pending: boolean; onSave: () => void; onClose: () => void }) {
  const t = useT();
  const [q, setQ] = useState("");
  const [allSvc, setAllSvc] = useState(f.service_ids.length === 0);
  const [allStaff, setAllStaff] = useState(f.staff_ids.length === 0);
  const set = (p: Partial<Form>) => setF({ ...f, ...p });
  const toggle = (arr: string[], id: string) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
  const byCat = useMemo(() => {
    const nq = q.trim().toLocaleLowerCase("tr");
    const list = nq ? services.filter((s) => `${s.code ?? ""} ${s.name_tr}`.toLocaleLowerCase("tr").includes(nq)) : services;
    return [...categories.map((c) => ({ c, items: list.filter((s) => s.category_id === c.id) })), { c: { id: "", name_tr: t("Kategorisiz"), sort_order: 9999 }, items: list.filter((s) => !s.category_id || !categories.some((c) => c.id === s.category_id)) }].filter((g) => g.items.length);
  }, [q, services, categories, t]);
  // önizleme: ilk seçili hizmet (ya da ilk hizmet) üzerinden örnek fiyat
  const sample = services.find((s) => s.id === f.service_ids[0]) ?? services[0];
  const input = toInput(f);
  const preview = sample ? applyRule(Number(sample.price), { ...input, id: "", is_active: true, date_from: null, date_to: null, time_from: null, time_to: null } as PriceRule) : null;
  const valid = f.name.trim() && Number(String(f.amount).replace(",", ".")) >= 0 && (!f.time_from === !f.time_to) && (allSvc || f.service_ids.length) && (allStaff || f.staff_ids.length);

  return (
    <Modal wide title={f.id ? t("Kuralı düzenle") : t("Yeni esnek fiyat kuralı")} onClose={onClose}>
      <div className="grid gap-4">
        <div className="grid sm:grid-cols-[1fr_auto] gap-2 items-end">
          <label className="f">{t("Kural adı")}<span className="inp"><input maxLength={80} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder={t("ör. Hafta içi sabah indirimi")} /></span></label>
          <label className="flex items-center gap-2 text-sm pb-2"><input type="checkbox" checked={f.is_active} onChange={(e) => set({ is_active: e.target.checked })} /> {t("Kural açık")}</label>
        </div>

        {/* Fiyat değişimi */}
        <fieldset className="grid gap-2 border-t border-line pt-3">
          <legend className="text-sm font-semibold">{t("Fiyat nasıl değişsin?")}</legend>
          <div className="flex flex-wrap gap-2 items-center">
            {(["down", "up", "fixed"] as Dir[]).map((d) => (
              <button key={d} type="button" aria-pressed={f.dir === d} onClick={() => set({ dir: d })} className={`btn sm ${f.dir === d ? "" : "ghost"}`}>{t(d === "down" ? "İndirim" : d === "up" ? "Zam" : "Sabit fiyat")}</button>
            ))}
            <span className="inp w-28"><input inputMode="decimal" className="text-right" value={f.amount} onChange={(e) => set({ amount: e.target.value })} aria-label={t("Değer")} /></span>
            {f.dir !== "fixed" ? (
              <span className="inp w-20"><select value={f.unit} onChange={(e) => set({ unit: e.target.value as Unit })} aria-label={t("Birim")}><option value="pct">%</option><option value="try">₺</option></select></span>
            ) : <span className="text-sm">₺</span>}
            {preview !== null && sample && <span className="text-xs text-muted">{t("Örnek")}: {sample.name_tr.slice(0, 40)} — <s>{money(sample.price)}</s> → <b className="text-ink">{money(preview)}</b></span>}
          </div>
        </fieldset>

        {/* Günler ve tarihler */}
        <fieldset className="grid gap-2 border-t border-line pt-3">
          <legend className="text-sm font-semibold">📅 {t("Günler ve tarihler")}</legend>
          <div className="flex flex-wrap gap-1">
            {DAY.map((d, i) => { const n = i + 1, on = f.days.includes(n); return <button key={d} type="button" aria-pressed={on} onClick={() => set({ days: on ? f.days.filter((x) => x !== n) : [...f.days, n].sort() })} className={`btn sm ${on ? "" : "ghost"}`}>{t(d)}</button>; })}
            <button type="button" className="btn ghost sm" onClick={() => set({ days: [1, 2, 3, 4, 5] })}>{t("Hafta içi")}</button>
            <button type="button" className="btn ghost sm" onClick={() => set({ days: [6, 7] })}>{t("Hafta sonu")}</button>
            {f.days.length > 0 && <button type="button" className="btn ghost sm" onClick={() => set({ days: [] })}>{t("Her gün")}</button>}
          </div>
          <span className="text-xs text-muted">{f.days.length ? "" : t("Gün seçilmezse her gün geçerli.")}</span>
          <div className="grid grid-cols-2 sm:w-96 gap-2">
            <label className="f">{t("Başlangıç tarihi")}<span className="inp"><input type="date" value={f.date_from} onChange={(e) => set({ date_from: e.target.value })} /></span></label>
            <label className="f">{t("Bitiş tarihi")}<span className="inp"><input type="date" value={f.date_to} onChange={(e) => set({ date_to: e.target.value })} /></span></label>
          </div>
          <span className="text-xs text-muted">{t("Tarih boş bırakılırsa süresiz geçerli.")}</span>
        </fieldset>

        {/* Saat */}
        <fieldset className="grid gap-2 border-t border-line pt-3">
          <legend className="text-sm font-semibold">🕘 {t("Saat")}</legend>
          <div className="flex flex-wrap gap-2 items-end">
            <label className="f">{t("Başlangıç")}<span className="inp"><input type="time" step={900} value={f.time_from} onChange={(e) => set({ time_from: e.target.value })} /></span></label>
            <label className="f">{t("Bitiş")}<span className="inp"><input type="time" step={900} value={f.time_to} onChange={(e) => set({ time_to: e.target.value })} /></span></label>
            {PRESETS.map((p) => <button key={p.l} type="button" className="btn ghost sm" onClick={() => set({ time_from: p.a, time_to: p.b })}>{t(p.l)} {p.a}–{p.b}</button>)}
            {(f.time_from || f.time_to) && <button type="button" className="btn ghost sm" onClick={() => set({ time_from: "", time_to: "" })}>{t("Tüm gün")}</button>}
          </div>
          <span className="text-xs text-muted">{t("Randevu bu aralıkta başlıyorsa kural uygulanır (bitiş saati hariç).")}</span>
        </fieldset>

        {/* Hizmetler */}
        <fieldset className="grid gap-2 border-t border-line pt-3">
          <legend className="text-sm font-semibold">💆 {t("Hizmetler")}</legend>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allSvc} onChange={(e) => { setAllSvc(e.target.checked); if (e.target.checked) set({ service_ids: [] }); }} /> {t("Tüm hizmetler")}</label>
          {!allSvc && <>
            <div className="flex gap-2 items-center"><span className="inp flex-1"><input placeholder={t("Hizmet ara (kod veya ad)")} value={q} onChange={(e) => setQ(e.target.value)} /></span><span className="text-xs text-muted whitespace-nowrap">{t("{n} seçili", { n: f.service_ids.length })}</span></div>
            <div className="grid gap-2 max-h-72 overflow-y-auto border border-line rounded-xl p-2">
              {byCat.map(({ c, items }) => {
                const allOn = items.every((s) => f.service_ids.includes(s.id));
                return (
                  <div key={c.id || "none"} className="grid gap-1">
                    <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={allOn} onChange={() => set({ service_ids: allOn ? f.service_ids.filter((x) => !items.some((s) => s.id === x)) : [...new Set([...f.service_ids, ...items.map((s) => s.id)])] })} /> {c.name_tr} <span className="text-xs text-muted font-normal">({items.length})</span></label>
                    <div className="grid sm:grid-cols-2 gap-x-3 pl-6">
                      {items.map((s) => <label key={s.id} className="flex items-center gap-2 text-xs min-w-0"><input type="checkbox" checked={f.service_ids.includes(s.id)} onChange={() => set({ service_ids: toggle(f.service_ids, s.id) })} /><span className="truncate">{s.name_tr}</span><span className="num text-muted ml-auto">{money(s.price)}</span></label>)}
                    </div>
                  </div>
                );
              })}
              {!byCat.length && <span className="text-xs text-muted">{t("Eşleşen hizmet yok.")}</span>}
            </div>
          </>}
        </fieldset>

        {/* Uzmanlar */}
        <fieldset className="grid gap-2 border-t border-line pt-3">
          <legend className="text-sm font-semibold">👤 {t("Uzmanlar")}</legend>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allStaff} onChange={(e) => { setAllStaff(e.target.checked); if (e.target.checked) set({ staff_ids: [] }); }} /> {t("Tüm uzmanlar")}</label>
          {!allStaff && <div className="flex flex-wrap gap-1">{staff.map((s) => { const on = f.staff_ids.includes(s.id); return <button key={s.id} type="button" aria-pressed={on} onClick={() => set({ staff_ids: toggle(f.staff_ids, s.id) })} className={`btn sm ${on ? "" : "ghost"}`}>{s.full_name}</button>; })}</div>}
        </fieldset>

        <div className="grid sm:grid-cols-[auto_140px] gap-3 border-t border-line pt-3 items-end">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.online} onChange={(e) => set({ online: e.target.checked })} /> {t("Online randevuda da uygula")}</label>
          <label className="f">{t("Sıra")}<span className="inp"><input type="number" value={f.sort_order} onChange={(e) => set({ sort_order: Number(e.target.value) })} /></span></label>
        </div>

        {err && <p className="pill bad">{err}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn ghost" onClick={onClose}>{t("Vazgeç")}</button>
          <button type="button" className="btn" disabled={pending || !valid} onClick={onSave}>{pending ? t("Kaydediliyor…") : t("Kaydet")}</button>
        </div>
      </div>
    </Modal>
  );
}
