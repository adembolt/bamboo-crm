"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Staff } from "@/lib/database.types";
import { useT } from "@/lib/i18n/client";
import { fmtDate, hhmm } from "@/lib/format";
import { reserveTime, deleteReserved } from "./actions";

/** DIKIDI "Reserve time" renkleri: tek renk seçilip tüm uzmanlar için kullanılabilir */
export const RESERVE_COLORS = ["#94a3b8", "#f59e0b", "#ef4444", "#8b5cf6", "#3b82f6", "#10b981", "#ec4899"];
const COLOR_KEY = "bamboo.reserveColor";
const toM = (s: string) => { const [h, m] = s.split(":").map(Number); return h * 60 + (m || 0); };

function Shell({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  const t = useT();
  return (
    <div className="fixed inset-0 z-40 bg-black/40 grid place-items-end sm:place-items-center p-0 sm:p-4" onClick={onClose} role="dialog" aria-modal aria-label={title}>
      <div className="bg-surface w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-card p-5 grid gap-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" className="btn ghost sm" onClick={onClose} aria-label={t("Kapat")}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export type ReserveTarget = { staffId: string | null; date: string; start: string };

export function ReserveDialog({ target, staff, onClose, onNotice }: { target: ReserveTarget; staff: Staff[]; onClose: () => void; onNotice?: (msg: string) => void }) {
  const t = useT();
  const router = useRouter();
  const [staffId, setStaffId] = useState(target.staffId ?? "");
  const [date, setDate] = useState(target.date);
  const [start, setStart] = useState(target.start);
  const [end, setEnd] = useState(() => hhmm(Math.min(toM(target.start) + 60, 23 * 60 + 55)));
  const [note, setNote] = useState("");
  const [color, setColor] = useState(() => { try { return localStorage.getItem(COLOR_KEY) || RESERVE_COLORS[0]; } catch { return RESERVE_COLORS[0]; } });
  const [err, setErr] = useState("");
  const [pending, start_] = useTransition();
  const quick = [30, 60, 90, 120, 180];

  function save() {
    setErr("");
    start_(async () => {
      const r = await reserveTime({ staffId, date, start, end, note, color });
      if (!r.ok) { setErr(r.error); return; }
      try { localStorage.setItem(COLOR_KEY, color); } catch {}
      if (r.overlaps > 0) onNotice?.(t("Rezerve edildi. Bu aralıkta {n} randevu var; onlar yerinde kaldı.", { n: r.overlaps }));
      router.refresh();
      onClose();
    });
  }
  return (
    <Shell title={t("Zamanı rezerve et")} onClose={onClose}>
      <p className="text-sm text-muted">{t("Uzmanın bu saatleri takvimde renkli 'meşgul' olarak kapanır. Online randevu bu saatlere verilmez; izin ve maaş hesaplarına girmez.")}</p>
      <label className="f">{t("Uzman")}<span className="inp"><select value={staffId} onChange={(e) => setStaffId(e.target.value)}><option value="">{t("— seçin —")}</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select></span></label>
      <div className="grid grid-cols-3 gap-2">
        <label className="f">{t("Tarih")}<span className="inp"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></span></label>
        <label className="f">{t("Başlangıç")}<span className="inp"><input type="time" step={300} value={start} onChange={(e) => setStart(e.target.value)} /></span></label>
        <label className="f">{t("Bitiş")}<span className="inp"><input type="time" step={300} value={end} onChange={(e) => setEnd(e.target.value)} /></span></label>
      </div>
      <div className="flex flex-wrap gap-1">{quick.map((m) => <button key={m} type="button" className="btn ghost sm" onClick={() => setEnd(hhmm(Math.min(toM(start) + m, 23 * 60 + 55)))}>+{m >= 60 ? `${m / 60} ${t("sa")}` : `${m} ${t("dk")}`}</button>)}</div>
      <label className="f">{t("Not (takvimde görünür)")}<span className="inp"><input maxLength={80} placeholder={t("ör. Yat hizmeti, toplantı, eğitim")} value={note} onChange={(e) => setNote(e.target.value)} /></span></label>
      <div className="grid gap-1">
        <span className="text-sm font-semibold">{t("Renk")}</span>
        <div className="flex gap-2 flex-wrap">{RESERVE_COLORS.map((c) => (
          <button key={c} type="button" aria-label={c} aria-pressed={color === c} onClick={() => setColor(c)} className="w-8 h-8 rounded-full border-2" style={{ background: c, borderColor: color === c ? "var(--ink)" : "transparent", outline: color === c ? "2px solid var(--surface)" : undefined, outlineOffset: -4 }} />
        ))}</div>
      </div>
      {err && <p className="pill bad">{err}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn ghost" onClick={onClose}>{t("Vazgeç")}</button>
        <button type="button" className="btn" disabled={pending || !staffId || !start || !end || end <= start} onClick={save}>{pending ? t("Kaydediliyor…") : t("Rezerve et")}</button>
      </div>
    </Shell>
  );
}

export type ReservedBlock = { id: string; staffName: string; date: string; a: number; b: number; reason: string; color: string };

export function ReservedInfo({ block, canWrite, onClose }: { block: ReservedBlock; canWrite: boolean; onClose: () => void }) {
  const t = useT();
  const router = useRouter();
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  return (
    <Shell title={t("Rezerve zaman")} onClose={onClose}>
      <div className="flex items-start gap-3">
        <span className="w-4 h-4 rounded-full mt-1 flex-none" style={{ background: block.color || RESERVE_COLORS[0] }} />
        <div className="grid">
          <b>{block.reason || t("Rezerve")}</b>
          <span className="text-sm text-muted">{block.staffName} · {fmtDate(block.date)} · <span className="num">{hhmm(block.a)}–{hhmm(block.b)}</span></span>
        </div>
      </div>
      {err && <p className="pill bad">{err}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn ghost" onClick={onClose}>{t("Kapat")}</button>
        {canWrite && <button type="button" className="btn ghost text-bad" disabled={pending} onClick={() => start(async () => { const r = await deleteReserved(block.id); if (!r.ok) { setErr(r.error); return; } router.refresh(); onClose(); })}>{t("Rezervasyonu kaldır")}</button>}
      </div>
    </Shell>
  );
}
