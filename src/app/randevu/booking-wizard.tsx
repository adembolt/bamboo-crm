"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { PhoneInput } from "@/components/phone-input";
import { flexPrice, type PriceRule } from "@/lib/flex-price";
import { GROUPS } from "@/lib/booking/groups";
import { t, pickName, type Lang } from "@/lib/booking/i18n";
import { money, todayIso, addDays } from "@/lib/format";

type Cat = { id: string; name_tr: string; name_en: string; name_ru: string; sort_order: number; color: string };
type Svc = { id: string; category_id: string | null; name: string; campaign: boolean; search: string; body: boolean; duration_min: number; price: number; price_min: number | null; session_count: number };
type StaffLite = { id: string; full_name: string; experience: string; title: string; languages: string[]; photo: string | null };
type Slot = { time: string; staffIds: string[] };

const fold = (s: string) => s.replace(/[İIı]/g, "i").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

export function BookingWizard(props: { lang: Lang; categories: Cat[]; services: Svc[]; staff: StaffLite[]; staffForService?: Record<string, string[]>; requiresApproval: boolean; maxDaysAhead: number; openDays: number[]; whatsapp: string; priceRules?: PriceRule[] }) {
  const { lang, categories, services, staff } = props;
  const d = t(lang);
  const [step, setStep] = useState(0);
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<string | null>(null);
  const [cat, setCat] = useState("");
  const [service, setService] = useState<Svc | null>(null);
  const [staffId, setStaffId] = useState<string | null>(null);
  const [date, setDate] = useState(todayIso());
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [finding, setFinding] = useState(false);
  const [time, setTime] = useState<string>("");
  const [form, setForm] = useState({ firstName: "", lastName: "", phone: "", email: "", notes: "", consent: true });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | { confirmed: boolean }>(null);
  const top = useRef<HTMLDivElement>(null);

  // Ana kategori kartları; kartlarda karşılığı olmayan yeni bir CRM kategorisi kendi kartını alır
  const groups = useMemo(() => {
    const known = new Set(GROUPS.flatMap((g) => g.cats));
    const base = GROUPS.map((g) => ({ key: g.key, img: g.img as string | null, name: g.name[lang], cats: g.cats.map((id) => categories.find((c) => c.id === id)).filter((c): c is Cat => !!c) }));
    const rest = categories.filter((c) => !known.has(c.id)).map((c) => ({ key: c.id, img: null as string | null, name: pickName(c, lang), cats: [c] }));
    return [...base, ...rest].filter((g) => g.cats.length);
  }, [categories, lang]);
  const open = groups.find((g) => g.key === group) ?? null;
  const found = useMemo(() => {
    const words = fold(q.trim()).split(/\s+/).filter(Boolean);
    return words.length ? services.filter((x) => { const h = fold(x.search); return words.every((w) => h.includes(w) || (x.body && /^(masaj|massag|массаж)/.test(w))); }) : [];
  }, [services, q]);

  /** Adım ya da kategori değişince kartın başına dön (uzun listenin ortasında kalınmasın) */
  const toTop = () => requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start" }));
  const go = (n: number) => { setStep(n); toTop(); };

  const days = useMemo(() => {
    const out: string[] = [];
    for (let i = 0; i <= Math.min(props.maxDaysAhead, 45); i++) {
      const iso = addDays(todayIso(), i);
      const wd = ((new Date(iso + "T12:00:00Z").getUTCDay() + 6) % 7) + 1;
      if (props.openDays.includes(wd)) out.push(iso);
    }
    return out;
  }, [props.maxDaysAhead, props.openDays]);

  useEffect(() => {
    if (step !== 2 || !service) return;
    let alive = true;
    const reset = setTimeout(() => { setSlots(null); setTime(""); }, 0);
    fetch(`/api/booking/slots?service=${service.id}&staff=${staffId ?? ""}&date=${date}`)
      .then((r) => r.json())
      .then((j) => { if (alive) setSlots(j.slots ?? []); })
      .catch(() => { if (alive) setSlots([]); });
    return () => { alive = false; clearTimeout(reset); };
  }, [step, service, staffId, date]);

  const staffName = (id: string | null) => staff.find((s) => s.id === id)?.full_name ?? d.anyStaff;
  const fmtDay = (iso: string) => { const dt = new Date(iso + "T12:00:00Z"); return { wd: d.weekdays[(dt.getUTCDay() + 6) % 7], day: dt.getUTCDate(), mon: d.months[dt.getUTCMonth()] }; };

  /** Seçili günden sonraki ilk boş günü arar */
  async function findNext() {
    if (!service) return;
    setFinding(true);
    try {
      for (const iso of days.filter((x) => x > date).slice(0, 21)) {
        const j = await fetch(`/api/booking/slots?service=${service.id}&staff=${staffId ?? ""}&date=${iso}`).then((r) => r.json());
        if (j.slots?.length) {
          setDate(iso);
          requestAnimationFrame(() => document.getElementById(`gun-${iso}`)?.scrollIntoView({ block: "nearest", inline: "center" }));
          return;
        }
      }
    } catch { /* ağ hatası: mevcut gün ekranda kalır */ } finally { setFinding(false); }
  }

  async function submit() {
    setErr("");
    if (!form.firstName.trim()) return setErr(d.errName);
    if (form.phone.replace(/\D/g, "").length < 8) return setErr(d.errPhone);
    if (!service || !time) return;
    setBusy(true);
    try {
      const r = await fetch("/api/booking/request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ serviceId: service.id, staffId, date, time, ...form, locale: lang }) });
      const j = await r.json();
      if (!r.ok) { setErr(j.error === "slot" ? d.errSlot : j.error === "phone" ? d.errPhone : j.error === "name" ? d.errName : j.error === "closed" ? d.closed : d.errGeneric); if (j.error === "slot") go(2); return; }
      setDone({ confirmed: !!j.confirmed }); go(4);
    } catch { setErr(d.errGeneric); } finally { setBusy(false); }
  }

  const steps = [d.stepService, d.stepStaff, d.stepTime, d.stepDetails, d.stepDone];
  const row = (s: Svc) => (
    <button key={s.id} type="button" className="rv-row" onClick={() => { setService(s); go(1); }}>
      <span className="min-w-0">
        {s.campaign && <span className="rv-tag">{d.campaign}</span>}
        <span className="t font-semibold block">{s.name}</span>
        <span className="text-[13px] text-muted">{s.duration_min} {d.min}{s.session_count > 1 ? ` · ${s.session_count}×` : ""}</span>
      </span>
      <span className="num font-bold whitespace-nowrap">{s.price_min ? `${money(s.price_min)}+` : money(s.price)}</span>
      <span className="chev" aria-hidden>›</span>
    </button>
  );
  const parts = [
    { label: d.morning, list: (slots ?? []).filter((s) => s.time < "12:00") },
    { label: d.afternoon, list: (slots ?? []).filter((s) => s.time >= "12:00" && s.time < "17:00") },
    { label: d.evening, list: (slots ?? []).filter((s) => s.time >= "17:00") },
  ].filter((p) => p.list.length);
  const sel = fmtDay(date);

  return (
    <div ref={top} data-step={step} className="rv-card grid gap-5">
      <div className="grid gap-2">
        <ol className="rv-steps" aria-hidden>{steps.map((s, i) => <li key={s} className={i <= step ? "on" : ""} />)}</ol>
        <p className="text-[13px] font-semibold text-muted">{step + 1}/{steps.length} · {steps[step]}</p>
      </div>

      {step === 0 && !open && (
        <div className="grid gap-4">
          <h2 className="text-2xl">{d.chooseCategory}</h2>
          <label className="inp"><input type="search" aria-label={d.search} placeholder={d.search} value={q} onChange={(e) => setQ(e.target.value)} /></label>
          {q.trim() ? (
            found.length
              ? <section aria-label={d.searchResults} className="rv-list">{found.slice(0, 60).map(row)}</section>
              : <p className="text-muted py-3">{d.nothing}</p>
          ) : (
            <div className="rv-cats">
              {groups.map((g) => (
                <button key={g.key} type="button" className="rv-cat" style={g.img ? { backgroundImage: `url(/icons/rv/${g.img}.webp)` } : undefined} onClick={() => { setGroup(g.key); setCat(""); toTop(); }}><b>{g.name}</b></button>
              ))}
            </div>
          )}
        </div>
      )}

      {step === 0 && open && (
        <div className="grid gap-4">
          <button type="button" className="btn ghost w-max" onClick={() => { setGroup(null); toTop(); }}>‹ {d.allCategories}</button>
          <h2 className="text-2xl">{open.name}</h2>
          {open.cats.length > 1 && (
            <div className="rv-chips">
              <button type="button" className="rv-chip" aria-pressed={!cat} onClick={() => setCat("")}>{d.all}</button>
              {open.cats.map((c) => <button key={c.id} type="button" className="rv-chip" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{pickName(c, lang)}</button>)}
            </div>
          )}
          {open.cats.filter((c) => !cat || c.id === cat).map((c) => (
            <section key={c.id} className="grid gap-2">
              {open.cats.length > 1 && <h3 className="text-lg mt-1">{pickName(c, lang)}</h3>}
              <div className="rv-list">{services.filter((s) => s.category_id === c.id).map(row)}</div>
            </section>
          ))}
        </div>
      )}

      {step === 1 && service && (
        <div className="grid gap-4">
          <h2 className="text-2xl">{d.chooseStaff}</h2>
          <Summary service={service} d={d} />
          <div className="grid gap-3">
            <button type="button" className="rv-person" onClick={() => { setStaffId(null); go(2); }}>
              <span className="rv-face" aria-hidden>✦</span>
              <span className="min-w-0 flex-1"><b className="block text-base">{d.anyStaff}</b><span className="text-sm text-muted">{d.anyStaffHint}</span></span>
              <span className="chev" aria-hidden>›</span>
            </button>
            {staff.filter((s) => { const m = props.staffForService?.[service.id]; return !m?.length || m.includes(s.id); }).map((s) => (
              <button key={s.id} type="button" className="rv-person" onClick={() => { setStaffId(s.id); go(2); }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <span className="rv-face" aria-hidden>{s.photo ? <img src={s.photo} alt="" loading="lazy" /> : s.full_name.split(" ").map((p) => p[0]).join("").slice(0, 2)}</span>
                <span className="min-w-0 flex-1"><b className="block text-base">{s.full_name}</b>{s.experience && <span className="rv-exp">{s.experience}</span>}<span className="text-sm text-muted">{s.title}{s.languages?.length ? ` · ${s.languages.join(" / ").toUpperCase()}` : ""}</span></span>
                <span className="chev" aria-hidden>›</span>
              </button>
            ))}
          </div>
          <button type="button" className="btn ghost w-max" onClick={() => go(0)}>‹ {d.back}</button>
        </div>
      )}

      {step === 2 && service && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <h2 className="text-2xl">{d.pickDate}</h2>
          <Summary service={service} d={d} extra={staffName(staffId)} />
          {err && <p className="text-bad font-semibold" role="alert">{err}</p>}
          <div className="rv-days">
            {days.map((iso) => { const f = fmtDay(iso); return (
              <button key={iso} id={`gun-${iso}`} type="button" className="rv-day" aria-pressed={iso === date} onClick={() => setDate(iso)}>
                <small>{iso === todayIso() ? d.today : iso === addDays(todayIso(), 1) ? d.tomorrow : f.wd}</small><b>{f.day}</b><small>{f.mon.slice(0, 3)}</small>
              </button>
            ); })}
          </div>
          <div className="grid gap-4 min-h-32 content-start" aria-live="polite">
            <h3 className="text-lg">{d.pickTime} · {sel.day} {sel.mon}</h3>
            {slots === null && <div className="rv-times" role="status" aria-label={d.loading}>{Array.from({ length: 8 }, (_, i) => <span key={i} className="rv-skel" />)}</div>}
            {slots && !slots.length && (
              <div className="grid gap-3">
                <p className="text-muted">{d.noSlots}</p>
                <button type="button" className="btn w-max" disabled={finding} onClick={findNext}>{finding ? d.loading : d.nextFree}</button>
              </div>
            )}
            {parts.map((p) => (
              <div key={p.label} className="grid gap-2">
                <span className="text-sm font-semibold text-muted">{p.label}</span>
                <div className="rv-times">
                  {p.list.map((s) => <button key={s.time} type="button" className="rv-time" aria-pressed={time === s.time} onClick={() => { setTime(s.time); setErr(""); }}>{s.time}</button>)}
                </div>
              </div>
            ))}
          </div>
          <div className="rv-bar">
            <button type="button" className="btn ghost" onClick={() => go(1)}>‹ {d.back}</button>
            <button type="button" className="btn" disabled={!time} onClick={() => go(3)}>{d.next}{time ? ` · ${time}` : ""} ›</button>
          </div>
        </div>
      )}

      {step === 3 && service && (
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <h2 className="text-2xl">{d.stepDetails}</h2>
          <Summary service={service} d={d} extra={`${staffName(staffId)} · ${sel.day} ${sel.mon} ${time}`} price={flexPrice(Number(service.price), props.priceRules, { serviceId: service.id, staffId, date, time, online: true }).price} />
          <div className="grid grid-cols-2 gap-3">
            <label className="f">{d.firstName} *<span className="inp"><input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} autoComplete="given-name" required /></span></label>
            <label className="f">{d.lastName}<span className="inp"><input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} autoComplete="family-name" /></span></label>
            <PhoneInput label={`${d.phone} *`} className="col-span-2" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} lang={lang} required />
            <label className="f col-span-2">{d.email}<span className="inp"><input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} type="email" autoComplete="email" /></span></label>
            <label className="f col-span-2">{d.notes}<span className="inp"><textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></span></label>
          </div>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })} className="mt-1" /> {d.consent}</label>
          {err && <p className="text-bad font-semibold" role="alert">{err}</p>}
          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" className="btn ghost" onClick={() => go(2)}>‹ {d.back}</button>
            <button type="submit" className="btn" disabled={busy}>{busy ? d.sending : d.submit}</button>
          </div>
        </form>
      )}

      {step === 4 && done && (
        <div className="grid gap-3 text-center py-6">
          <div className="rv-face justify-self-center" aria-hidden>✓</div>
          <h2 className="text-2xl">{d.doneTitle}</h2>
          <p className="text-muted">{done.confirmed ? d.doneConfirmed : d.doneApproval}</p>
          {props.whatsapp && <a className="btn ghost justify-self-center" href={`https://wa.me/${props.whatsapp}`} target="_blank" rel="noreferrer">{d.whatsapp}</a>}
          <button type="button" className="btn justify-self-center" onClick={() => { go(0); setGroup(null); setQ(""); setService(null); setStaffId(null); setTime(""); setDone(null); }}>{d.newBooking}</button>
        </div>
      )}
    </div>
  );
}

function Summary({ service, d, extra, price }: { service: Svc; d: ReturnType<typeof t>; extra?: string; price?: number }) {
  return (
    <div className="rounded-2xl bg-gold-soft px-4 py-3 flex items-center gap-3">
      <div className="min-w-0 flex-1"><b className="block">{service.name}</b><span className="text-[13px] text-muted">{d.duration}: {service.duration_min} {d.min}{extra ? ` · ${extra}` : ""}</span></div>
      <div className="num font-bold text-right">{price !== undefined && price !== Number(service.price) ? <><s className="block text-xs text-muted font-normal">{money(service.price)}</s>{money(price)}</> : money(service.price)}</div>
    </div>
  );
}
