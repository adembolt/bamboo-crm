"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Staff } from "@/lib/database.types";
import type { DayItem } from "@/lib/queries/calendar";
import type { DayVisit } from "@/lib/queries/kasa";
import { minutesOfDay, hhmm, money, fmtTime, fullName, duration, todayIso, fmtDate, fmtWeekdayShort } from "@/lib/format";
import { moveItem, resizeItem } from "./actions";
import type { PickedCustomer } from "@/components/customer-picker";
import { VisitEditor } from "./visit-editor";
import { setVisitFlag } from "./visit-actions";
import { loadVisitForClose } from "@/app/panel/kasa/actions";
import { CloseDialog } from "@/app/panel/kasa/close-dialog";
import { StaffAvatar } from "@/components/staff-avatar";
import { useT, useLang } from "@/lib/i18n/client";
import { localName, staffTitle } from "@/lib/i18n/core";
import { DayHoursEditor, type DayHoursTarget } from "./day-hours-editor";
import { weekdayOf, workWindows, offBlocks, offHours, isWorking, type SchedRow, type DayHourRow } from "@/lib/schedule";
import { ReserveDialog, ReservedInfo, RESERVE_COLORS, type ReserveTarget, type ReservedBlock } from "./reserve-dialog";
import type { PriceRule } from "@/lib/flex-price";

type ServiceLite = { id: string; category_id: string | null; code: string | null; name_tr: string; name_en: string; name_ru?: string | null; duration_min: number; buffer_min: number; price: number; kind: string };
type CategoryLite = { id: string; name_tr: string; name_en?: string | null; name_ru?: string | null; sort_order: number; color: string };

const PX_DESKTOP = 1.7; // DIKIDI gibi: 1 saat ≈ 100px
const PX_MOBILE = 1.2; // telefonda DIKIDI gibi daha sık: 1 saat = 72px

/** Telefon genişliği (768px altı) */
function useIsMobile() {
  const [m, setM] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(max-width: 767px)");
    const on = () => setM(q.matches);
    on(); q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return m;
}
const GRID_MIN = 15;

const dayOf = (iso: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(new Date(iso));
type Col = { key: string; date: string; staffId: string | null; name: string; title: string; color: string; photo: string | null; items: DayItem[]; kind: "staff" | "day" };

export function DayCalendar(props: {
  date: string;
  /** haftalık görünüm: 7 gün sütun, tek uzman */
  week?: { dates: string[]; staffId: string };
  staff: Staff[];
  items: DayItem[];
  timeOff: { id?: string; staff_id: string; starts_at: string; ends_at: string; reason: string; kind?: string; color?: string }[];
  /** esnek fiyat kuralları (randevu penceresinde fiyatı otomatik ayarlar) */
  priceRules?: PriceRule[];
  schedules: SchedRow[];
  dayHours: DayHourRow[];
  settings: { open_time: string; close_time: string; slot_minutes: number };
  services: ServiceLite[];
  staffServices: Record<string, string[]>;
  overrides?: Record<string, { p: number | null; d: number | null }>;
  canManage?: boolean;
  categories: CategoryLite[];
  canWrite: boolean;
  openVisit?: string;
  newDraft?: { staffId: string; startHHMM: string; serviceId: string };
  /** telefondaki + düğmesi: açılışta yeni randevu penceresi */
  autoNew?: boolean;
}) {
  const { date, staff, items, settings, canWrite } = props;
  const t = useT();
  const isMobile = useIsMobile();
  const ppm = isMobile ? PX_MOBILE : PX_DESKTOP;
  const [filterOpen, setFilterOpen] = useState(false);
  const [deskFilter, setDeskFilter] = useState(false); // masaüstü: personel seçim listesi
  const lang = useLang();
  const router = useRouter();
  const svcById = useMemo(() => new Map(props.services.map((s) => [s.id, s])), [props.services]);
  // kayıtlı ad Türkçe; başka dilde katalogdaki çeviri gösterilir
  const svcName = (it: { service_id: string | null; service_name: string }) => { const s = lang !== "tr" && it.service_id ? svcById.get(it.service_id) : undefined; return s ? localName(s, lang) : it.service_name; };
  const salonOpen = toMin(settings.open_time);
  const salonClose = toMin(settings.close_time);
  // Görünen saat aralığı: salon saatleri, o gün(ler) personelin uzatılmış çalışma saatleri ve randevular hangisi genişse
  const [openMin, closeMin] = useMemo(() => {
    // her gün en az 08:00–24:00 görünür
    let lo = Math.min(salonOpen, 8 * 60), hi = Math.max(salonClose, 24 * 60);
    const dates = props.week ? props.week.dates : [date];
    for (const d of dates) for (const s of staff) {
      for (const [a, b] of workWindows(s.id, weekdayOf(d), props.schedules, salonOpen, salonClose, { mode: s.schedule_mode, date: d, rows: props.dayHours })) { lo = Math.min(lo, a); hi = Math.max(hi, b); }
    }
    for (const it of items) { if (it.status === "cancelled") continue; lo = Math.min(lo, minutesOfDay(it.starts_at)); const e = minutesOfDay(it.ends_at); hi = Math.max(hi, e < minutesOfDay(it.starts_at) ? 1440 : e); }
    return [Math.max(0, Math.floor(lo / 60) * 60), Math.min(1440, Math.ceil(hi / 60) * 60)];
  }, [salonOpen, salonClose, props.week, date, staff, props.schedules, props.dayHours, items]);
  const totalMin = closeMin - openMin;
  // personelin bir gündeki çalışma pencereleri / izinleri
  const hoursFor = (staffId: string, d: string) => {
    const mode = staff.find((x) => x.id === staffId)?.schedule_mode;
    const w = workWindows(staffId, weekdayOf(d), props.schedules, salonOpen, salonClose, { mode, date: d, rows: props.dayHours });
    const o = offBlocks(staffId, d, props.timeOff);
    const fullOff = o.some((x) => x.a <= openMin && x.b >= closeMin);
    return { w, o, grey: offHours(w, openMin, closeMin), working: w.length > 0 && !fullOff, fullOff };
  };
  const hoursOf = { get: (staffId: string) => hoursFor(staffId, date) };
  const [hoursEdit, setHoursEdit] = useState<DayHoursTarget | null>(null);
  /** Başlıktaki çalışma saati satırı: yönetici tıklayınca küçük düzenleme penceresi açılır */
  const hoursLine = (staffId: string, d: string, its: { starts_at: string; ends_at: string; status: string }[]) => {
    const h = hoursFor(staffId, d);
    const txt = h.fullOff ? t("İzinli") : !h.w.length ? t("Çalışmıyor") : h.w.map(([a, b]) => `${hhmm(a)}–${hhmm(b)}`).join(", ");
    const cls = `text-[10px] num truncate ${h.working ? "text-muted" : "text-warn font-semibold"}`;
    if (!props.canManage) return <div className={cls}>{txt}</div>;
    return (
      <button type="button" className={`${cls} w-full rounded hover:bg-sunk hover:text-ink underline decoration-dotted underline-offset-2`} title={t("Çalışma saatini değiştir")}
        onClick={(e) => setHoursEdit({ staffId, staffName: staff.find((x) => x.id === staffId)?.full_name ?? "", date: d, windows: h.w, x: e.clientX, y: e.clientY,
          items: its.filter((i) => i.status !== "cancelled" && i.status !== "no_show").map((i) => ({ start: minutesOfDay(i.starts_at), end: minutesOfDay(i.ends_at) })) })}>
        {txt} ✎
      </button>
    );
  };
  const workCheck = (staffId: string | null, startMin: number, dur: number, d: string = date) => {
    if (!staffId) return true; const h = hoursFor(staffId, d); return isWorking(startMin, startMin + dur, h.w, h.o);
  };
  const week = props.week;
  const [selectedVisit, setSelectedVisit] = useState<string | null>(props.openVisit ?? null);
  // sağ tık menüsü ve karttan ödeme
  const [menu, setMenu] = useState<{ x: number; y: number; it: DayItem } | null>(null);
  const [closing, setClosing] = useState<DayVisit | null>(null);
  const [menuErr, setMenuErr] = useState("");
  const [menuBusy, startMenu] = useTransition();
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(null); };
    window.addEventListener("click", close); window.addEventListener("scroll", close, true); window.addEventListener("keydown", key);
    return () => { window.removeEventListener("click", close); window.removeEventListener("scroll", close, true); window.removeEventListener("keydown", key); };
  }, [menu]);
  function flag(it: DayItem, status: "confirmed" | "arrived" | "no_show") {
    if (status === "no_show" && !confirm(t("{name} gelmedi olarak işaretlensin mi?", { name: it.visit.customer ? fullName(it.visit.customer) : t("Müşteri yok") }))) return;
    setMenuErr("");
    startMenu(async () => { const r = await setVisitFlag(it.visit_id, status); if (!r.ok) setMenuErr(r.error); else router.refresh(); });
  }
  function pay(it: DayItem) {
    setMenuErr("");
    startMenu(async () => { const r = await loadVisitForClose(it.visit_id); if (!r.ok) setMenuErr(r.error); else setClosing(r.visit); });
  }
  // şimdiki saat çizgisi (yalnızca bugün) + açılışta o saate kaydır
  const scrollRef = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState<{ date: string; min: number } | null>(null);
  const nowMinFor = (d: string) => (now && now.date === d ? now.min : null);
  useEffect(() => {
    const tick = () => setNow({ date: todayIso(), min: minutesOfDay(new Date().toISOString()) });
    const first = setTimeout(() => {
      tick();
      const el = scrollRef.current;
      if (el) {
        const shown = week ? week.dates : [date];
        const live = items.filter((i) => i.status !== "cancelled").map((i) => minutesOfDay(i.starts_at));
        const workStart = Math.min(...staff.flatMap((x) => hoursFor(x.id, shown[0]).w.map(([w]) => w)), salonOpen);
        const target = shown.includes(todayIso()) ? minutesOfDay(new Date().toISOString()) - 60 : (live.length ? Math.min(...live) : workStart) - 30;
        el.scrollTop = Math.max(0, (target - openMin) * ppm);
      }
    }, 0);
    const iv = setInterval(tick, 60000);
    return () => { clearTimeout(first); clearInterval(iv); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, ppm]);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [hiddenLoaded, setHiddenLoaded] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => {
      try { const raw = localStorage.getItem("bamboo-cal-hidden-staff"); if (raw) setHidden(new Set(JSON.parse(raw))); } catch {}
      setHiddenLoaded(true);
    }, 0);
    return () => clearTimeout(id);
  }, []);
  function persistHidden(next: Set<string>) {
    setHidden(next);
    try { localStorage.setItem("bamboo-cal-hidden-staff", JSON.stringify([...next])); } catch {}
  }
  function toggleStaff(id: string) { const n = new Set(hidden); if (n.has(id)) n.delete(id); else n.add(id); persistHidden(n); }
  const [reserve, setReserve] = useState<ReserveTarget | null>(null);
  const [reservedOpen, setReservedOpen] = useState<ReservedBlock | null>(null);
  const [draft, setDraft] = useState<{ staffId: string | null; startHHMM: string; date?: string; visitId?: string; customer?: PickedCustomer; serviceId?: string } | null>(props.newDraft ? { ...props.newDraft, date: props.date } : null);
  /** + düğmesi: ilk çalışan uzman, bugünse bir sonraki çeyrek saat, değilse mesai başı */
  const quickDraft = () => {
    const s0 = staff.find((x) => !hidden.has(x.id) && hoursFor(x.id, date).working) ?? staff.find((x) => !hidden.has(x.id)) ?? staff[0];
    const start = date === todayIso() ? Math.ceil(minutesOfDay(new Date().toISOString()) / GRID_MIN) * GRID_MIN : (s0 ? hoursFor(s0.id, date).w[0]?.[0] : undefined) ?? salonOpen;
    return { staffId: s0?.id ?? null, date, startHHMM: hhmm(Math.max(openMin, Math.min(start, closeMin - settings.slot_minutes))) };
  };
  const quickRef = useRef(quickDraft);
  useEffect(() => { quickRef.current = quickDraft; });
  useEffect(() => {
    const onNew = () => { if (canWrite) setDraft(quickRef.current()); };
    const onFilter = () => setFilterOpen(true);
    window.addEventListener("bamboo-cal-new", onNew); window.addEventListener("bamboo-cal-filter", onFilter);
    const id = props.autoNew ? setTimeout(onNew, 0) : undefined;
    return () => { window.removeEventListener("bamboo-cal-new", onNew); window.removeEventListener("bamboo-cal-filter", onFilter); if (id) clearTimeout(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const byStaff = useMemo(() => {
    const m = new Map<string, DayItem[]>();
    for (const s of staff) m.set(s.id, []);
    const unassigned: DayItem[] = [];
    for (const it of items) {
      if (it.status === "cancelled") continue;
      if (it.staff_id && m.has(it.staff_id)) m.get(it.staff_id)!.push(it);
      else unassigned.push(it);
    }
    return { m, unassigned };
  }, [items, staff]);



  function onSlotClick(col: Col, minute: number) {
    if (!canWrite) return;
    const snapped = Math.floor(minute / GRID_MIN) * GRID_MIN;
    setDraft({ staffId: col.staffId, date: col.date, startHHMM: hhmm(Math.max(openMin, Math.min(snapped, closeMin - settings.slot_minutes))) });
  }

  /* ---- sürükle-bırak (fare/kalem): taşı veya alt kenardan süre değiştir; bırakınca onay sorulur ---- */
  type Drag = { mode: "move" | "resize"; it: DayItem; x0: number; y0: number; grab: number; a: number; dur: number; staffId: string | null; date: string; curMin: number; curStaff: string | null; curDate: string; curDur: number; active: boolean };
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const [confirmMove, setConfirmMove] = useState<Drag | null>(null);
  const [moveErr, setMoveErr] = useState("");
  const [moving, startMove] = useTransition();
  const snap = (m: number) => Math.round(m / GRID_MIN) * GRID_MIN;
  // Dokunmatik (iPhone/iPad): basılı tut (~0,4 sn) → sürükle; kısa dokunuş randevuyu açar, normal kaydırma bozulmaz.
  const touchArmed = useRef(false);
  useEffect(() => {
    // sürükleme sırasında sayfanın kaymasını engelle (iOS Safari yalnız pasif olmayan touchmove ile durur)
    const block = (ev: TouchEvent) => { if (dragRef.current?.active || touchArmed.current) ev.preventDefault(); };
    window.addEventListener("touchmove", block, { passive: false });
    return () => window.removeEventListener("touchmove", block);
  }, []);
  function beginDrag(e: React.PointerEvent, it: DayItem, mode: "move" | "resize") {
    if (!canWrite || (e.pointerType !== "touch" && e.button !== 0)) return;
    if (it.status === "completed") return; // ödemesi alınmış
    const isTouch = e.pointerType === "touch";
    const a = minutesOfDay(it.starts_at), b = minutesOfDay(it.ends_at);
    const col = (e.currentTarget as HTMLElement).closest("[data-col]") as HTMLElement | null;
    const rect = col?.getBoundingClientRect();
    const grab = rect ? openMin + (e.clientY - rect.top) / ppm - a : 0;
    const d0 = dayOf(it.starts_at);
    dragRef.current = { mode, it, x0: e.clientX, y0: e.clientY, grab, a, dur: b - a, staffId: it.staff_id, date: d0, curMin: a, curStaff: it.staff_id, curDate: d0, curDur: b - a, active: false };
    if (mode === "resize") e.stopPropagation();
    let pressTimer: ReturnType<typeof setTimeout> | null = null;
    let last = { x: e.clientX, y: e.clientY };
    if (isTouch) {
      pressTimer = setTimeout(() => {
        pressTimer = null;
        if (!dragRef.current) return;
        touchArmed.current = true;
        dragRef.current.active = true; // kart "kalkar": hedef saat önizlemesi hemen görünür
        try { navigator.vibrate?.(25); } catch { /* yok */ }
        setDrag({ ...dragRef.current });
      }, 400);
    }
    const place = (x: number, y: number) => {
      const d = dragRef.current; if (!d) return;
      if (d.mode === "move") {
        const el = document.elementFromPoint(x, y)?.closest("[data-col]") as HTMLElement | null;
        if (el) {
          const r = el.getBoundingClientRect();
          const m = snap(openMin + (y - r.top) / ppm - d.grab);
          d.curMin = Math.max(openMin, Math.min(m, closeMin - d.dur));
          d.curStaff = el.dataset.staff || null;
          d.curDate = el.dataset.date || d.date;
        }
      } else {
        const dy = (y - d.y0) / ppm;
        d.curDur = Math.max(GRID_MIN, Math.min(snap(d.dur + dy), closeMin - d.a));
      }
      setDrag({ ...d });
    };
    // kenara yaklaşınca takvimi kendiliğinden kaydır (görünmeyen saate taşıyabilmek için)
    const edge = setInterval(() => {
      const d = dragRef.current, sc = scrollRef.current; if (!d?.active || !sc) return;
      const r = sc.getBoundingClientRect(), zone = 48;
      let dy = 0, dx = 0;
      if (last.y < r.top + zone) dy = -12; else if (last.y > r.bottom - zone) dy = 12;
      if (last.x < r.left + zone + 40) dx = -12; else if (last.x > r.right - zone) dx = 12;
      if (dy || dx) { sc.scrollTop += dy; sc.scrollLeft += dx; place(last.x, last.y); }
    }, 30);
    const move = (ev: PointerEvent) => {
      const d = dragRef.current; if (!d) return;
      last = { x: ev.clientX, y: ev.clientY };
      if (!d.active) {
        if (isTouch && !touchArmed.current) {
          // basılı tutmadan kaydırıyorsa sürükleme değil, normal kaydırma
          if (Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) > 8) cleanup();
          return;
        }
        if (!isTouch && Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) < 5) return;
      }
      d.active = true;
      place(ev.clientX, ev.clientY);
    };
    const cleanup = () => {
      if (pressTimer) clearTimeout(pressTimer);
      clearInterval(edge);
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel);
      const armed = touchArmed.current; touchArmed.current = false;
      const d = dragRef.current; dragRef.current = null; setDrag(null);
      return { d, armed };
    };
    const cancel = () => { cleanup(); };
    const up = () => {
      const { d, armed } = cleanup();
      if (armed) { suppressClick.current = true; setTimeout(() => { suppressClick.current = false; }, 400); }
      if (!d?.active) return;
      suppressClick.current = true; setTimeout(() => { suppressClick.current = false; }, isTouch ? 400 : 50);
      const changed = d.mode === "move" ? d.curMin !== d.a || d.curStaff !== d.staffId || d.curDate !== d.date : d.curDur !== d.dur;
      if (changed) { setMoveErr(""); setConfirmMove(d); }
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", cancel);
  }
  function doMove() {
    const d = confirmMove; if (!d) return;
    startMove(async () => {
      let r = d.mode === "move" ? await moveItem(d.it.id, d.curDate, hhmm(d.curMin), d.curStaff) : await resizeItem(d.it.id, d.curDur);
      if (!r.ok && "roomConflict" in r && r.roomConflict && window.confirm(`⚠ ${r.error}\n\n${t("Yine de kaydedilsin mi?")}`)) {
        r = d.mode === "move" ? await moveItem(d.it.id, d.curDate, hhmm(d.curMin), d.curStaff, true) : await resizeItem(d.it.id, d.curDur, true);
      }
      if (!r.ok) { setMoveErr(r.error); return; }
      setConfirmMove(null); router.refresh();
    });
  }
  const staffName = (id: string | null) => (id ? staff.find((s) => s.id === id)?.full_name ?? "—" : t("Atanmamış"));

  const visibleStaff = staff.filter((s) => !hidden.has(s.id));
  const weekStaff = week ? staff.find((s) => s.id === week.staffId) ?? null : null;
  const columns: Col[] = week
    ? week.dates.map((d) => ({ key: d, date: d, staffId: week.staffId, name: d, title: "", color: weekStaff?.color ?? "#9aa69c", photo: null, kind: "day" as const,
        items: items.filter((it) => it.status !== "cancelled" && it.staff_id === week.staffId && dayOf(it.starts_at) === d) }))
    : visibleStaff.map((s) => ({ key: s.id, date, staffId: s.id, name: s.full_name, title: staffTitle(s, lang), color: s.color, photo: s.photo_url, kind: "staff" as const, items: byStaff.m.get(s.id) ?? [] }));
  const hiddenWithItems = week ? [] : staff.filter((s) => hidden.has(s.id) && (byStaff.m.get(s.id)?.length ?? 0) > 0);
  if (!week && byStaff.unassigned.length) columns.push({ key: "none", date, staffId: null, name: t("Atanmamış"), title: "", color: "#9aa69c", photo: null, kind: "staff", items: byStaff.unassigned });

  /** Saat ekseni. Masaüstü: DIKIDI gibi tam saatler büyük ve koyu, yarım saatler küçük; solda ve sağda. */
  const timeAxis = (side: "left" | "right") => (
    <div className={`relative bg-surface sticky z-10 ${side === "left" ? "left-0 border-r" : "right-0 border-l"} border-line`} style={{ height: totalMin * ppm, backgroundImage: isMobile ? `repeating-linear-gradient(to bottom, transparent 0, transparent ${30 * ppm - 1}px, color-mix(in srgb, var(--line) 55%, transparent) ${30 * ppm - 1}px, color-mix(in srgb, var(--line) 55%, transparent) ${30 * ppm}px), repeating-linear-gradient(to bottom, transparent 0, transparent ${60 * ppm - 1}px, var(--line) ${60 * ppm - 1}px, var(--line) ${60 * ppm}px)` : undefined }}>
      {side === "left" && now && columns.some((c) => c.date === now.date) && now.min >= openMin && now.min <= closeMin && <div className="absolute right-0 px-1 text-[10px] font-bold text-white rounded-l -translate-y-1/2 z-10" style={{ top: (now.min - openMin) * ppm, background: "var(--bad)" }}>{hhmm(now.min)}</div>}
      {Array.from({ length: Math.floor(totalMin / 30) + 1 }, (_, i) => openMin + i * 30).filter((m) => m % 30 === 0).map((m) => isMobile ? (
        <div key={m} className={`absolute left-0 right-0 text-center num ${m % 60 === 0 ? "text-[13px] text-muted" : "text-[11px] text-muted/70"}`} style={{ top: (m - openMin) * ppm + 4 }}>{hhmm(m)}</div>
      ) : (
        <div key={m} className={`absolute left-0 right-0 text-center num -translate-y-1/2 ${m % 60 === 0 ? "text-[15px] font-semibold text-ink/80" : "text-[11px] text-muted/70"}`} style={{ top: (m - openMin) * ppm }}>
          {hhmm(m)}
        </div>
      ))}
    </div>
  );

  return (
    <div className="panel p-0 overflow-hidden cal-light max-md:rounded-none max-md:border-x-0 max-md:border-b-0">
      <div className="max-md:hidden flex items-center gap-2 flex-wrap px-3 py-2 border-b border-line bg-surface" aria-label={t("Takvimde görünen personel")}>
        {week && <span className="eyebrow mr-1">{t("Uzman")}</span>}
        {week && staff.map((s) => (
          <button key={s.id} type="button" onClick={() => router.push(`/panel/takvim?v=week&d=${date}&s=${s.id}`)} aria-pressed={s.id === week.staffId}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${s.id === week.staffId ? "bg-green-soft border-green text-ink" : "bg-surface border-line text-muted hover:text-ink"}`}>
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: s.color }} />{s.full_name.split(" ")[0]}
            {(() => { const n = items.filter((it) => it.staff_id === s.id && it.status !== "cancelled").length; return n ? <span className="num opacity-70">·{n}</span> : null; })()}
          </button>
        ))}
        {!week && <div className="relative">
          <button type="button" onClick={() => setDeskFilter((o) => !o)} aria-expanded={deskFilter}
            className="inline-flex items-center gap-2 h-[34px] px-3 rounded border border-line bg-surface text-sm font-semibold hover:bg-sunk">
            {hidden.size ? t("Seçili personel") : t("Tüm personel")}
            <span className="num rounded-full bg-sunk px-1.5 text-[12px]">{staff.length - hidden.size}</span>
            <span aria-hidden className="text-[10px] text-muted">▾</span>
          </button>
          {deskFilter && <>
            <div className="fixed inset-0 z-40" onClick={() => setDeskFilter(false)} />
            <div className="absolute left-0 top-[40px] z-50 w-72 rounded-lg border border-line bg-surface shadow-card p-2 grid gap-1">
              {staff.map((s) => {
                const on = !hidden.has(s.id);
                const n = byStaff.m.get(s.id)?.length ?? 0;
                return (
                  <label key={s.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-sunk cursor-pointer text-sm">
                    <input type="checkbox" checked={on} onChange={() => toggleStaff(s.id)} />
                    <StaffAvatar staff={{ id: s.id, full_name: s.full_name, color: s.color, photo_url: s.photo_url }} size={24} />
                    <span className="flex-1 truncate">{s.full_name}</span>
                    {n > 0 && <span className="num text-xs text-muted">{t("{n} randevu", { n })}</span>}
                  </label>
                );
              })}
              <div className="border-t border-line pt-2 mt-1 grid gap-1">
                <button type="button" className="btn ghost sm justify-start" onClick={() => persistHidden(new Set())}>{t("Tümünü göster")}</button>
                <button type="button" className="btn ghost sm justify-start" onClick={() => persistHidden(new Set(staff.filter((s) => !hoursOf.get(s.id)?.working && !(byStaff.m.get(s.id)?.length)).map((s) => s.id)))}>{t("Sadece bugün çalışanlar")}</button>
                <button type="button" className="btn ghost sm justify-start" onClick={() => persistHidden(new Set(staff.filter((s) => !(byStaff.m.get(s.id)?.length)).map((s) => s.id)))}>{t("Sadece randevusu olanlar")}</button>
              </div>
            </div>
          </>}
        </div>}
        {hiddenLoaded && hiddenWithItems.length > 0 && <span className="w-full text-[11px] text-warn">{t("Gizli ama bugün randevusu olan: {names}", { names: hiddenWithItems.map((s) => s.full_name).join(", ") })}</span>}
      </div>
      <div ref={scrollRef} className="overflow-auto max-h-[calc(100dvh-150px)] min-h-[420px] max-md:max-h-[calc(100dvh-262px)] max-md:min-h-[320px] overscroll-contain">
        <div style={{ paddingBottom: isMobile ? 96 : 0, display: "grid", gridTemplateColumns: isMobile ? `40px repeat(${columns.length}, minmax(112px, 1fr))` : `58px repeat(${columns.length}, minmax(132px, 1fr)) 58px` }}>
          {/* başlıklar */}
          <div className="sticky top-0 left-0 z-30 bg-surface border-b border-line grid place-items-center">
            {isMobile && <button type="button" onClick={() => setFilterOpen(true)} aria-label={t("Takvimde görünen personel")} className="w-10 h-10 grid place-items-center text-muted">
              <svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden><rect x="2" y="5" width="15" height="14" rx="2" /><path d="M2 9h15" /><path d="M6 12.5h.01M9.5 12.5h.01M13 12.5h.01M6 15.5h.01" strokeWidth="2.2" strokeLinecap="round" /><circle cx="20" cy="13" r="2.6" fill="currentColor" stroke="none" /><path d="M15.5 21c.4-2.6 2.2-4 4.5-4s4.1 1.4 4.5 4z" fill="currentColor" stroke="none" /></svg>
            </button>}
          </div>
          {columns.map((c) => c.kind === "day" ? (
            <div key={c.key} className={`sticky top-0 z-20 border-b border-l border-line px-1.5 py-2 min-w-0 text-center ${c.date === now?.date ? "bg-green-soft" : "bg-surface"}`}>
              <button type="button" onClick={() => router.push(`/panel/takvim?d=${c.date}`)} className="w-full grid leading-tight hover:underline" title={t("Gün görünümüne geç")}>
                <span className="text-[11px] text-muted font-semibold">{fmtWeekdayShort(c.date, lang)}</span>
                <span className={`text-lg font-bold num ${c.date === now?.date ? "text-green" : ""}`}>{Number(c.date.slice(8))}</span>
              </button>
              {c.staffId && hoursLine(c.staffId, c.date, c.items)}
              <div className="text-[10px] text-muted">{c.items.length ? t("{n} randevu", { n: c.items.length }) : "—"}</div>
            </div>
          ) : (
            <div key={c.key} className="sticky top-0 z-20 bg-surface border-b border-l border-line px-1.5 py-2 min-w-0" title={`${c.name}${c.title ? " · " + c.title : ""}`}>
              <div className={isMobile ? "flex flex-col items-center text-center gap-1 min-w-0" : "flex flex-row items-center text-left gap-2 min-w-0"}>
                {c.staffId ? <StaffAvatar staff={{ id: c.staffId, full_name: c.name, color: c.color, photo_url: c.photo }} size={isMobile ? 44 : 34} editable={props.canManage && !isMobile} /> : <span className="w-9 h-9 rounded-full flex-none grid place-items-center text-muted" style={{ background: "var(--sunk)" }}>?</span>}
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="font-semibold truncate text-[13.5px] max-md:text-[14px] max-md:font-medium">{c.name}</div>
                  
                  {!isMobile && c.staffId && hoursLine(c.staffId, c.date, c.items)}
                </div>
              </div>
            </div>
          ))}

          {!isMobile && <div className="sticky top-0 right-0 z-30 bg-surface border-b border-l border-line" />}

          {/* saat ekseni (masaüstünde DIKIDI gibi solda ve sağda) */}
          {timeAxis("left")}

          {/* sütunlar */}
          {columns.map((col) => (
            <div
              key={col.key}
              data-col={col.key}
              data-staff={col.staffId ?? ""}
              data-date={col.date}
              className={`relative border-l border-line ${drag?.active && drag.mode === "move" && drag.curStaff === col.staffId && drag.curDate === col.date ? "bg-green-soft/40" : ""}`}
              style={{ height: totalMin * ppm, backgroundImage: isMobile ? `repeating-linear-gradient(to bottom, transparent 0, transparent ${30 * ppm - 1}px, color-mix(in srgb, var(--line) 55%, transparent) ${30 * ppm - 1}px, color-mix(in srgb, var(--line) 55%, transparent) ${30 * ppm}px), repeating-linear-gradient(to bottom, transparent 0, transparent ${60 * ppm - 1}px, var(--line) ${60 * ppm - 1}px, var(--line) ${60 * ppm}px)` : `repeating-linear-gradient(to bottom, transparent 0, transparent ${30 * ppm - 1}px, color-mix(in srgb, var(--line) 60%, transparent) ${30 * ppm - 1}px, color-mix(in srgb, var(--line) 60%, transparent) ${30 * ppm}px), repeating-linear-gradient(to bottom, transparent 0, transparent ${60 * ppm - 1}px, var(--line) ${60 * ppm - 1}px, var(--line) ${60 * ppm}px)` }}
              onClick={(e) => {
                // sürükle-bırak bittiğinde tarayıcı sütuna da "tıklama" gönderir; yeni randevu penceresi açılmasın
                if (suppressClick.current || dragRef.current) return;
                if ((e.target as HTMLElement).closest("[data-item]")) return;
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                onSlotClick(col, openMin + (e.clientY - rect.top) / ppm);
              }}
              role={canWrite ? "button" : undefined}
              aria-label={t("{name} sütunu", { name: col.kind === "day" ? fmtDate(col.date) : col.name })}
            >
              {col.staffId && hoursFor(col.staffId, col.date).grey.map(([a, b]) => (
                <div key={`g${a}`} aria-hidden className="absolute left-0 right-0 pointer-events-none" style={{ top: (a - openMin) * ppm, height: (b - a) * ppm, background: isMobile ? "repeating-linear-gradient(135deg, color-mix(in srgb, var(--muted) 30%, transparent) 0 1px, transparent 1px 9px)" : "color-mix(in srgb, var(--muted) 16%, transparent)" }} />
              ))}
              {col.staffId && hoursFor(col.staffId, col.date).o.map((o) => {
                const a = Math.max(openMin, o.a), b = Math.min(closeMin, o.b);
                if (b <= a) return null;
                if (o.kind === "reserved" && o.id) {
                  const c = o.color || RESERVE_COLORS[0];
                  return (
                    <button key={`r${o.id}`} type="button" data-item
                      onClick={() => setReservedOpen({ id: o.id!, staffName: col.name, date: col.date, a: o.a, b: o.b, reason: o.reason, color: c })}
                      className="absolute left-1 right-1 rounded-lg text-left text-[11px] font-semibold px-2 py-1 overflow-hidden z-[4] border"
                      title={`${o.reason || t("Rezerve")} · ${hhmm(o.a)}–${hhmm(o.b)}`}
                      style={{ top: (a - openMin) * ppm, height: Math.max(18, (b - a) * ppm - 2), borderColor: c, color: "var(--ink)", background: `repeating-linear-gradient(135deg, color-mix(in srgb, ${c} 38%, var(--surface)) 0 7px, color-mix(in srgb, ${c} 22%, var(--surface)) 7px 14px)` }}>
                      ⛔ {o.reason && o.reason !== "Rezerve" ? o.reason : t("Rezerve")} <span className="num opacity-70">{hhmm(o.a)}–{hhmm(o.b)}</span>
                    </button>
                  );
                }
                return <div key={`o${o.a}`} className="absolute left-0 right-0 pointer-events-none text-[11px] font-semibold text-muted px-2 py-1" style={{ top: (a - openMin) * ppm, height: (b - a) * ppm, background: "repeating-linear-gradient(135deg, color-mix(in srgb, var(--muted) 18%, transparent) 0 6px, color-mix(in srgb, var(--muted) 8%, transparent) 6px 12px)" }}>{o.reason ? t(o.reason) : t("Müsait değil")}</div>;
              })}
              {drag?.active && drag.mode === "move" && drag.curStaff === col.staffId && drag.curDate === col.date && (
                <div aria-hidden className="absolute left-1 right-1 rounded-lg border-2 border-dashed pointer-events-none z-20 px-2 py-1 text-[11px] font-bold" style={{ top: (drag.curMin - openMin) * ppm, height: Math.max(22, drag.dur * ppm - 2), borderColor: "var(--green)", background: "color-mix(in srgb, var(--green) 12%, var(--surface))" }}>
                  {hhmm(drag.curMin)}–{hhmm(drag.curMin + drag.dur)}{!workCheck(drag.curStaff, drag.curMin, drag.dur, drag.curDate) && <span className="text-warn"> · {t("çalışma saati dışı")}</span>}
                </div>
              )}
              {(() => { const nm = nowMinFor(col.date); return nm !== null && nm >= openMin && nm <= closeMin ? <div aria-hidden className="absolute left-0 right-0 h-0.5 z-[5] pointer-events-none" style={{ top: (nm - openMin) * ppm, background: "var(--bad)" }} /> : null; })()}
              {col.items.map((it) => {
                const a = minutesOfDay(it.starts_at), b = minutesOfDay(it.ends_at);
                const top = (a - openMin) * ppm, h = Math.max(22, (b - a) * ppm - 2);
                const c = it.visit.customer;
                const multi = items.filter((x) => x.visit_id === it.visit_id && x.status !== "cancelled").length > 1;
                const isDragged = drag?.active && drag.it.id === it.id;
                const hh = isDragged && drag.mode === "resize" ? Math.max(22, drag.curDur * ppm - 2) : h;
                const canDrag = canWrite && it.status !== "completed";
                return (
                  <button
                    key={it.id}
                    data-item
                    onClick={() => { if (suppressClick.current) return; setSelectedVisit(it.visit_id); }}
                    onPointerDown={(e) => beginDrag(e, it, "move")}
                    onDragStart={(e) => e.preventDefault()}
                    onContextMenu={(e) => { e.preventDefault(); if (touchArmed.current || dragRef.current) return; setMenuErr(""); setMenu({ x: Math.min(e.clientX, window.innerWidth - 230), y: Math.min(e.clientY, window.innerHeight - 330), it }); }}
                    className={`absolute left-[3px] right-[3px] rounded-[4px] max-md:left-1 max-md:right-1 max-md:rounded-xl text-left px-2 py-1 max-md:px-2.5 max-md:py-1.5 overflow-hidden border select-none flex flex-col justify-start items-stretch gap-px ${canDrag ? "cursor-grab active:cursor-grabbing" : ""} ${isDragged && drag.mode === "move" ? "opacity-40" : ""}`}
                    style={{
                      top, height: hh, zIndex: isDragged ? 15 : undefined, WebkitTouchCallout: "none",
                      background: it.status === "no_show" ? "var(--bad-bg)" : it.visit.color ? `color-mix(in srgb, ${it.visit.color} 45%, var(--surface))` : it.status === "completed" || it.status === "arrived" ? "var(--sage-deep)" : "var(--sage)",
                      backgroundImage: it.break_min > 0 ? `repeating-linear-gradient(135deg, transparent 0 5px, color-mix(in srgb, var(--muted) 25%, transparent) 5px 7px)` : undefined,
                      backgroundSize: it.break_min > 0 ? `100% ${it.break_min * ppm}px` : undefined,
                      backgroundPosition: "bottom", backgroundRepeat: "no-repeat",
                      borderColor: it.room_conflict ? "var(--bad)" : "transparent", borderLeftWidth: 0, borderWidth: it.room_conflict ? 2 : undefined,
                      color: it.status !== "no_show" && !it.visit.color ? "var(--sage-ink)" : undefined,
                    }}
                    title={[`${it.first_visit ? "★ " + t("Yeni müşteri") + " · " : ""}${c ? fullName(c) : t("Müşteri yok")}${c?.phone ? " · " + c.phone : ""}`, `${fmtTime(it.starts_at)}–${fmtTime(it.ends_at)} · ${svcName(it)}`, `${t(STATUS_LABEL[it.status])}${it.price ? " · " + money(Number(it.price) - Number(it.discount || 0)) : ""}`, it.room ? `${it.room_conflict ? "⚠ " + t("Oda çakışması") + ": " : "🚪 "}${it.room}` : "", it.visit.notes || it.notes || ""].filter(Boolean).join("\n")}
                  >
                    {isMobile && hh < 40 ? (
                      <div className="text-[12.5px] leading-tight flex items-center gap-1 min-w-0">
                        <span className="num opacity-90 flex-none">{fmtTime(it.starts_at)}</span>
                        {it.first_visit && <NewBadge t={t} />}
                        <b className="truncate">{c ? fullName(c) : t("Müşteri yok")}</b>
                      </div>
                    ) : isMobile ? <>
                      <div className="text-[12.5px] num leading-tight flex items-center gap-1 min-w-0 opacity-90">
                        <span className="truncate">{fmtTime(it.starts_at)}–{fmtTime(it.ends_at)}</span>
                        <span className="ml-auto flex-none flex items-center gap-1">
                          {(it.notes || it.visit.notes) && <span aria-label={t("Not")} className="w-4 h-4 rounded-full grid place-items-center bg-white/90 text-[9px]" style={{ color: "var(--sage-ink)" }}>✎</span>}
                          {it.visit.source === "online" && <span aria-label={t("Online randevu")} className="text-[11px]">🌐</span>}
                          {it.room_conflict && <RoomWarn room={it.room ?? ""} t={t} />}
                          <StatusDot status={it.status} t={t} />
                        </span>
                      </div>
                      <div className={`text-[15px] font-semibold leading-tight ${hh >= 70 ? "line-clamp-2 break-words" : "truncate"}`}>{it.first_visit && <NewBadge t={t} />} {c ? fullName(c) : t("Müşteri yok")}</div>
                      {c?.phone && hh >= 52 && <div className="text-[12.5px] num leading-tight truncate opacity-90">{c.phone}</div>}
                      {hh >= 70 && <div className={`text-[12.5px] leading-tight opacity-90 break-words ${hh >= 130 ? "line-clamp-5" : hh >= 100 ? "line-clamp-3" : "line-clamp-1"}`}>{svcName(it)}</div>}
                    </> : <>
                    {/* masaüstü: DIKIDI kartı — saat, ad, telefon, hizmet */}
                    <div className="text-[12px] num leading-tight flex items-center gap-1 min-w-0">
                      <span className="opacity-80 truncate">{isDragged && drag.mode === "resize" ? `${fmtTime(it.starts_at)}–${hhmm(a + drag.curDur)} · ${duration(drag.curDur, lang)}` : fmtTime(it.starts_at)}</span>
                      <span className="ml-auto flex-none flex items-center gap-1">
                        {(c?.no_show_count ?? 0) > 0 && <span className="text-bad font-bold" title={t("Gelmeme sayısı: {n}", { n: c!.no_show_count })}>⚠{c!.no_show_count}</span>}
                        {multi && <span title={t("Bu ziyarette birden fazla hizmet var")}>⧉</span>}
                        {(it.notes || it.visit.notes) && <span title={it.visit.notes || it.notes}>✎</span>}
                        {it.visit.source === "online" && <span title={t("Online randevu")}>🌐</span>}
                        {it.first_visit && <NewBadge t={t} />}
                        {it.room_conflict && <RoomWarn room={it.room ?? ""} t={t} />}
                        <StatusDot status={it.status} t={t} />
                      </span>
                    </div>
                    <div className={`text-[13px] font-bold leading-tight ${hh >= 64 ? "line-clamp-2 break-words" : "truncate"}`}>{c ? fullName(c) : t("Müşteri yok")}</div>
                    {c?.phone && hh >= 50 && <div className="text-[12px] num leading-tight truncate opacity-85">{c.phone}</div>}
                    {hh >= 64 && <div className={`text-[12px] leading-tight opacity-85 break-words ${hh >= 130 ? "line-clamp-5" : hh >= 95 ? "line-clamp-3" : "line-clamp-1"}`}>{svcName(it)}</div>}
                    {it.room && hh >= 86 && <div className={`text-[11px] leading-tight truncate ${it.room_conflict ? "text-bad font-bold" : "opacity-70"}`}>{it.room_conflict ? "⚠" : "🚪"} {it.room}</div>}
                    </>}
                    {canDrag && <span aria-hidden onPointerDown={(e) => beginDrag(e, it, "resize")} className="absolute left-0 right-0 bottom-0 h-1.5 cursor-ns-resize" title={t("Süreyi değiştirmek için sürükleyin")} />}
                  </button>
                );
              })}
            </div>
          ))}
          {!isMobile && timeAxis("right")}
        </div>
      </div>

      {filterOpen && (
        <div className="md:hidden fixed inset-0 z-[55]" role="dialog" aria-modal aria-label={t("Takvimde görünen personel")}>
          <div className="absolute inset-0 bg-black/50" onClick={() => setFilterOpen(false)} />
          <div className="absolute left-0 right-0 bottom-0 rounded-t-2xl bg-surface border-t border-line p-4 grid gap-3 max-h-[80vh] overflow-y-auto" style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}>
            <div className="flex items-center justify-between"><b>{week ? t("Uzman") : t("Takvimde görünen personel")}</b><button type="button" className="btn ghost sm" onClick={() => setFilterOpen(false)} aria-label={t("Kapat")}>✕</button></div>
            <div className="grid gap-1">
              {staff.map((s) => {
                const on = week ? s.id === week.staffId : !hidden.has(s.id);
                const n = week ? items.filter((it) => it.staff_id === s.id && it.status !== "cancelled").length : byStaff.m.get(s.id)?.length ?? 0;
                return (
                  <button key={s.id} type="button" aria-pressed={on}
                    onClick={() => { if (week) { setFilterOpen(false); router.push(`/panel/takvim?v=week&d=${date}&s=${s.id}`); } else toggleStaff(s.id); }}
                    className={`flex items-center gap-3 rounded-xl px-2 py-2 text-left ${on ? "bg-sunk" : "opacity-60"}`}>
                    <StaffAvatar staff={{ id: s.id, full_name: s.full_name, color: s.color, photo_url: s.photo_url }} size={36} />
                    <span className="flex-1 min-w-0"><span className="block font-semibold truncate">{s.full_name}</span><span className="block text-xs text-muted">{t("{n} randevu", { n })}</span></span>
                    <span aria-hidden className={`w-6 h-6 rounded-full grid place-items-center text-sm ${on ? "bg-[var(--accent)] text-white" : "border border-line"}`}>{on ? "✓" : ""}</span>
                  </button>
                );
              })}
            </div>
            {!week && <div className="flex flex-wrap gap-2">
              {hidden.size > 0 && <button type="button" className="btn ghost sm" onClick={() => persistHidden(new Set())}>{t("Tümünü göster")}</button>}
              <button type="button" className="btn ghost sm" onClick={() => persistHidden(new Set(staff.filter((s) => !hoursOf.get(s.id)?.working && !(byStaff.m.get(s.id)?.length)).map((s) => s.id)))}>{t("Sadece bugün çalışanlar")}</button>
              <button type="button" className="btn ghost sm" onClick={() => persistHidden(new Set(staff.filter((s) => !(byStaff.m.get(s.id)?.length)).map((s) => s.id)))}>{t("Sadece randevusu olanlar")}</button>
            </div>}
          </div>
        </div>
      )}

      {menuErr && !menu && <div role="alert" className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 pill bad shadow-card cursor-pointer" onClick={() => setMenuErr("")}>{menuErr}</div>}
      {menu && (() => {
        const it = menu.it, c = it.visit.customer, st = it.status;
        const paid = st === "completed";
        const Item = ({ onClick, children, danger, disabled }: { onClick: () => void; children: React.ReactNode; danger?: boolean; disabled?: boolean }) => (
          <button type="button" role="menuitem" disabled={disabled || menuBusy} onClick={(e) => { e.stopPropagation(); setMenu(null); onClick(); }}
            className={`w-full text-left px-3 py-1.5 text-sm rounded-md hover:bg-sunk disabled:opacity-40 disabled:hover:bg-transparent ${danger ? "text-bad" : ""}`}>{children}</button>
        );
        return (
          <div role="menu" aria-label={t("Randevu işlemleri")} onClick={(e) => e.stopPropagation()} className="fixed z-50 w-56 rounded-xl border border-line bg-surface shadow-card p-1" style={{ left: menu.x, top: menu.y }}>
            <div className="px-3 py-1.5 border-b border-line mb-1">
              <div className="text-sm font-bold truncate">{c ? fullName(c) : t("Müşteri yok")}</div>
              <div className="text-[11px] text-muted truncate num">{fmtTime(it.starts_at)}–{fmtTime(it.ends_at)} · {svcName(it)}</div>
            </div>
            <Item onClick={() => setSelectedVisit(it.visit_id)}>✎ {t("Randevuyu aç")}</Item>
            {canWrite && st === "pending" && <Item onClick={() => flag(it, "confirmed")}>✓ {t("Onayla")}</Item>}
            {canWrite && !paid && st !== "arrived" && <Item onClick={() => flag(it, "arrived")}>● {t("Geldi")}</Item>}
            {canWrite && !paid && st !== "no_show" && <Item danger onClick={() => flag(it, "no_show")}>✕ {t("Gelmedi")}</Item>}
            {canWrite && !paid && <Item onClick={() => pay(it)}>₺ {t("Ödeme al")}</Item>}
            {c?.phone && <Item onClick={() => window.open(`https://wa.me/${c.phone.replace(/\D/g, "")}`, "_blank", "noopener")}>✆ {t("WhatsApp'ta yaz")}</Item>}
            {c && <Item onClick={() => router.push(`/panel/musteriler/${c.id}`)}>☺ {t("Müşteri kartı")}</Item>}
          </div>
        );
      })()}
      {closing && <CloseDialog v={closing} staffName={(id) => staff.find((s) => s.id === id)?.full_name ?? "—"} onClose={() => setClosing(null)} onDone={() => { setClosing(null); router.refresh(); }} />}

      {selectedVisit && (
        <VisitEditor
          key={selectedVisit}
          visitId={selectedVisit}
          staff={staff}
          services={props.services}
          categories={props.categories}
          staffServices={props.staffServices}
          overrides={props.overrides}
          priceRules={props.priceRules}
          openTime={hhmm(openMin)}
          closeTime={hhmm(Math.min(closeMin, 1439))}
          canWrite={canWrite}
          onClose={() => setSelectedVisit(null)}
        />
      )}

      {confirmMove && (
        <Modal title={confirmMove.mode === "move" ? t("Randevuyu taşı") : t("Süreyi değiştir")} onClose={() => !moving && setConfirmMove(null)}>
          <div className="grid gap-3">
            <div className="rounded-xl border border-line p-3 grid gap-1 text-sm">
              <b>{confirmMove.it.visit.customer ? fullName(confirmMove.it.visit.customer) : t("Müşteri yok")} · {svcName(confirmMove.it)}</b>
              {confirmMove.mode === "move" ? (
                <>
                  <span className="num">{t("Saat")}: {hhmm(confirmMove.a)}–{hhmm(confirmMove.a + confirmMove.dur)} → <b>{hhmm(confirmMove.curMin)}–{hhmm(confirmMove.curMin + confirmMove.dur)}</b></span>
                  {confirmMove.curDate !== confirmMove.date && <span className="num">{t("Tarih")}: {fmtDate(confirmMove.date)} → <b>{fmtDate(confirmMove.curDate)}</b></span>}
                  {confirmMove.curStaff !== confirmMove.staffId && <span>{t("Uzman")}: {staffName(confirmMove.staffId)} → <b>{staffName(confirmMove.curStaff)}</b></span>}
                </>
              ) : (
                <span className="num">{t("Süre")}: {duration(confirmMove.dur, lang)} → <b>{duration(confirmMove.curDur, lang)}</b> ({hhmm(confirmMove.a)}–{hhmm(confirmMove.a + confirmMove.curDur)})</span>
              )}
            </div>
            {!workCheck(confirmMove.curStaff, confirmMove.mode === "move" ? confirmMove.curMin : confirmMove.a, confirmMove.mode === "move" ? confirmMove.dur : confirmMove.curDur, confirmMove.curDate) && <p className="pill" style={{ background: "var(--warn-bg)", color: "var(--warn)" }}>⚠ {t("Uzman bu saatte çalışmıyor veya izinli.")}</p>}
            {confirmMove.curStaff && confirmMove.it.service_id && props.staffServices[confirmMove.curStaff]?.length && !props.staffServices[confirmMove.curStaff].includes(confirmMove.it.service_id) ? <p className="pill" style={{ background: "var(--warn-bg)", color: "var(--warn)" }}>⚠ {t("Bu hizmet seçilen uzmanın hizmet listesinde yok.")}</p> : null}
            {moveErr && <p className="pill bad">{moveErr}</p>}
            <div className="flex gap-2 justify-end">
              <button type="button" className="btn ghost" disabled={moving} onClick={() => setConfirmMove(null)}>{t("Vazgeç")}</button>
              <button type="button" className="btn" disabled={moving} onClick={doMove}>{moving ? t("Kaydediliyor…") : confirmMove.mode === "move" ? t("Taşı") : t("Kaydet")}</button>
            </div>
          </div>
        </Modal>
      )}

      {reserve && <ReserveDialog target={reserve} staff={staff} onClose={() => setReserve(null)} onNotice={(m) => setMenuErr(m)} />}
      {reservedOpen && <ReservedInfo block={reservedOpen} canWrite={canWrite} onClose={() => setReservedOpen(null)} />}
      {hoursEdit && <DayHoursEditor key={`${hoursEdit.staffId}${hoursEdit.date}`} target={hoursEdit} onClose={() => setHoursEdit(null)} />}

      {draft && (
        <VisitEditor
          key={`new-${draft.date ?? date}-${draft.staffId}-${draft.startHHMM}`}
          visitId={null}
          draft={{ date: draft.date ?? date, staffId: draft.staffId, time: draft.startHHMM, customer: draft.customer, serviceId: draft.serviceId }}
          workCheck={workCheck}
          staff={staff}
          services={props.services}
          categories={props.categories}
          staffServices={props.staffServices}
          overrides={props.overrides}
          priceRules={props.priceRules}
          openTime={hhmm(openMin)}
          closeTime={hhmm(Math.min(closeMin, 1439))}
          canWrite={canWrite}
          onClose={() => setDraft(null)}
          onReserve={canWrite ? () => { const d0 = draft; setDraft(null); setReserve({ staffId: d0.staffId, date: d0.date ?? date, start: d0.startHHMM }); } : undefined}
        />
      )}
    </div>
  );
}

function toMin(t: string) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
}

export function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  const t = useT();
  return (
    <div className="fixed inset-0 z-40 bg-black/40 grid place-items-end sm:place-items-center p-0 sm:p-4" onClick={onClose} role="dialog" aria-modal aria-label={title}>
      <div className="bg-surface w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-card p-5 grid gap-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">{title}</h2>
          <button className="btn ghost sm" onClick={onClose} aria-label={t("Kapat")}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

const STATUS_LABEL: Record<string, string> = { pending: "Onay bekliyor", confirmed: "Onaylandı", arrived: "Geldi", completed: "Ödendi", no_show: "Gelmedi", cancelled: "İptal" };
const STATUS_STYLE: Record<string, { ch: string; bg: string; fg: string }> = {
  pending: { ch: "?", bg: "var(--warn-bg)", fg: "var(--warn)" },
  confirmed: { ch: "✓", bg: "var(--sunk)", fg: "var(--ink)" },
  arrived: { ch: "●", bg: "var(--good-bg)", fg: "var(--good)" },
  completed: { ch: "₺", bg: "var(--good)", fg: "#fff" },
  no_show: { ch: "✕", bg: "var(--bad-bg)", fg: "var(--bad)" },
  cancelled: { ch: "–", bg: "var(--sunk)", fg: "var(--muted)" },
};
/** DIKIDI "New customer": müşterinin ilk randevusu */
function NewBadge({ t }: { t: (s: string) => string }) {
  return <span title={t("Yeni müşteri — ilk randevusu")} className="flex-none inline-block rounded px-1 text-[9px] font-black uppercase tracking-wide leading-[14px] align-middle" style={{ background: "#3fae4f", color: "#fff" }}>{t("Yeni")}</span>;
}
function StatusDot({ status, t }: { status: string; t: (s: string) => string }) {
  const st = STATUS_STYLE[status] ?? STATUS_STYLE.confirmed;
  return <span title={t(STATUS_LABEL[status] ?? status)} aria-label={t(STATUS_LABEL[status] ?? status)} className="flex-none w-3.5 h-3.5 mt-px rounded-full grid place-items-center text-[9px] font-black leading-none" style={{ background: st.bg, color: st.fg }}>{st.ch}</span>;
}

/* Oda çakışması işareti: aynı saatte aynı odada kapasiteden fazla işlem */
function RoomWarn({ room, t }: { room: string; t: (s: string, v?: Record<string, string | number>) => string }) {
  return <span title={`${t("Oda çakışması")}: ${room}`} aria-label={t("Oda çakışması")} className="flex-none rounded px-1 text-[10px] font-bold leading-[14px] bg-[var(--bad)] text-white">⚠ {t("Oda")}</span>;
}
