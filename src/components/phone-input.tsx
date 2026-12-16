"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { COUNTRIES, FAVORITES, checkNational, countryByIso, flag, parseStored, splitInternational, toE164 } from "@/lib/phone";

type Lang = "tr" | "en" | "ru" | "de";
const TXT: Record<Lang, Record<string, string>> = {
  tr: { search: "Ülke ara…", country: "Ülke kodu", number: "Telefon numarası", hint0: "Başındaki 0 kendiliğinden silinir · yabancı numara için +kod yazın ya da ülke seçin", short: "Numara kısa görünüyor", long: "Numara uzun görünüyor", trp: "Türkiye numarası genelde 5 ile başlar (5xx xxx xx xx)", digits: "hane", none: "Eşleşen ülke yok" },
  en: { search: "Search country…", country: "Country code", number: "Phone number", hint0: "A leading 0 is removed · for abroad type +code or pick a country", short: "Number looks too short", long: "Number looks too long", trp: "Turkish mobile numbers start with 5 (5xx xxx xx xx)", digits: "digits", none: "No matching country" },
  ru: { search: "Поиск страны…", country: "Код страны", number: "Номер телефона", hint0: "Начальный 0 удаляется · для других стран введите +код или выберите страну", short: "Номер выглядит коротким", long: "Номер выглядит длинным", trp: "Турецкие мобильные номера начинаются с 5 (5xx xxx xx xx)", digits: "цифр", none: "Страна не найдена" },
  de: { search: "Land suchen…", country: "Ländervorwahl", number: "Telefonnummer", hint0: "Führende 0 wird entfernt · für Ausland +Vorwahl eingeben oder Land wählen", short: "Nummer scheint zu kurz", long: "Nummer scheint zu lang", trp: "Türkische Mobilnummern beginnen mit 5", digits: "Ziffern", none: "Kein Land gefunden" },
};
const PLACEHOLDER: Record<string, string> = { TR: "532 123 45 67", GB: "7700 900123", DE: "1512 3456789", RU: "912 345 67 89", US: "201 555 0123", PL: "512 345 678", UA: "50 123 4567", NL: "6 12345678", IR: "912 345 6789" };

/**
 * Telefon alanı: ülke seçici (bayrak + kod, aranabilir) + ulusal numara.
 * Değer her zaman E.164 ("+905321234567"). Formlarda `name` verilirse gizli input ile gönderilir;
 * denetimli kullanımda `value` + `onChange`.
 */
export function PhoneInput(props: {
  name?: string; value?: string; defaultValue?: string; onChange?: (e164: string) => void;
  required?: boolean; disabled?: boolean; autoFocus?: boolean; lang?: Lang; id?: string; autoComplete?: string;
  /** verilirse alan etiketle birlikte ("f" düzeniyle) çizilir */
  label?: React.ReactNode; className?: string;
}) {
  const lang: Lang = props.lang ?? "tr";
  const tx = TXT[lang] ?? TXT.tr;
  const init = parseStored(props.value ?? props.defaultValue);
  const [iso, setIso] = useState(init.iso);
  const [national, setNational] = useState(init.national);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [touched, setTouched] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // denetimli kullanımda dışarıdan gelen değer değişirse (ör. form sıfırlandı) eşitle
  const controlled = props.value !== undefined;
  const lastSent = useRef(toE164(init.iso, init.national));
  useEffect(() => {
    if (!controlled || props.value === lastSent.current) return;
    const p = parseStored(props.value);
    lastSent.current = props.value ?? "";
    setIso(p.iso); setNational(p.national);
  }, [controlled, props.value]);

  const names = useMemo(() => { try { return new Intl.DisplayNames([lang], { type: "region" }); } catch { return null; } }, [lang]);
  const nameOf = (i: string) => (i === "XK" ? "Kosova" : names?.of(i) ?? i);
  const list = useMemo(() => {
    const nq = q.trim().toLocaleLowerCase(lang).replace(/^\+/, "");
    const all = COUNTRIES.map((c) => ({ ...c, name: nameOf(c.iso) }));
    const hit = nq ? all.filter((c) => c.name.toLocaleLowerCase(lang).includes(nq) || c.dial.startsWith(nq) || c.iso.toLowerCase() === nq) : all;
    const fav = FAVORITES.map((f) => hit.find((c) => c.iso === f)).filter(Boolean) as typeof hit;
    const rest = hit.filter((c) => !FAVORITES.includes(c.iso)).sort((a, b) => a.name.localeCompare(b.name, lang));
    return { fav, rest };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, lang, names]);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const close = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function emit(nextIso: string, nextNat: string) {
    const v = toE164(nextIso, nextNat);
    lastSent.current = v;
    props.onChange?.(v);
  }
  function onNumber(raw: string) {
    // "+44 7700…" / "0044 7700…" yazılır ya da yapıştırılırsa: kod tamamlanınca ülke kendiliğinden seçilir
    if (/^\s*(\+|00)/.test(raw)) {
      const intl = splitInternational(raw);
      if (intl) { setIso(intl.iso); setNational(intl.national); emit(intl.iso, intl.national); return; }
      setNational(raw.replace(/[^\d+\s]/g, "")); // kod henüz tamamlanmadı ("+4"); kayıt boş kalır
      props.onChange?.(""); lastSent.current = "";
      return;
    }
    const v = raw.replace(/[^\d\s()-]/g, "").replace(/^\s+/, "");
    setNational(v); emit(iso, v); // başındaki 0 kayıtta atılır (cleanNational), ekrandan çıkınca da silinir
  }
  function onBlurNumber() {
    setTouched(true);
    const c = countryByIso(iso);
    if (c.trunk0 && /^\s*0(?!0)/.test(national)) setNational(national.replace(/^\s*0/, ""));
  }
  function pick(i: string) {
    setIso(i); setOpen(false); setQ("");
    emit(i, national);
  }

  const c = countryByIso(iso);
  const chk = checkNational(iso, national);
  const warn = touched && !chk.ok ? (chk.reason === "short" ? `${tx.short} (${nameOf(iso)}: ${c.min === c.max ? c.min : `${c.min}–${c.max}`} ${tx.digits})` : chk.reason === "long" ? tx.long : tx.trp) : "";

  const field = (
    <span ref={boxRef} className="relative grid gap-1 w-full">
      <span className="inp">
        <button type="button" disabled={props.disabled} aria-label={`${tx.country}: ${nameOf(iso)} +${c.dial}`} aria-expanded={open} aria-haspopup="listbox"
          onClick={() => setOpen(!open)}
          className="flex-none flex items-center gap-1 pr-2 mr-2 border-r border-line text-sm font-semibold text-ink num whitespace-nowrap cursor-pointer">
          <span className="text-base leading-none">{flag(iso)}</span> +{c.dial} <span className="text-muted text-[10px]">▾</span>
        </button>
        <input id={props.id} type="tel" inputMode="tel" autoComplete={props.autoComplete ?? "tel-national"} aria-label={tx.number}
          value={national} disabled={props.disabled} required={props.required} autoFocus={props.autoFocus}
          placeholder={PLACEHOLDER[iso] ?? tx.number} onChange={(e) => onNumber(e.target.value)} onBlur={onBlurNumber} />
        {props.name && <input type="hidden" name={props.name} value={toE164(iso, national)} />}
      </span>
      {open && (
        <div role="listbox" aria-label={tx.country} className="absolute z-50 left-0 top-full mt-1 w-72 max-w-[85vw] bg-surface border border-line rounded-xl shadow-card p-2 grid gap-1 text-ink font-normal">
          <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx.search} className="bg-sunk rounded-lg px-2 py-1.5 text-sm outline-none"
            onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); if (e.key === "Enter") { e.preventDefault(); const f = list.fav[0] ?? list.rest[0]; if (f) pick(f.iso); } }} />
          <div className="max-h-64 overflow-y-auto grid">
            {[...list.fav, ...(list.fav.length && list.rest.length ? [null] : []), ...list.rest].map((x, i) => x === null
              ? <hr key={`hr${i}`} className="my-1 border-line" />
              : (
                <button key={x.iso + x.dial} type="button" role="option" aria-selected={x.iso === iso} onClick={() => pick(x.iso)}
                  className={`flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-sm hover:bg-sunk ${x.iso === iso ? "bg-sunk font-semibold" : ""}`}>
                  <span className="text-base leading-none">{flag(x.iso)}</span>
                  <span className="flex-1 truncate">{x.name}</span>
                  <span className="num text-muted">+{x.dial}</span>
                </button>
              ))}
            {!list.fav.length && !list.rest.length && <span className="text-xs text-muted p-2">{tx.none}</span>}
          </div>
        </div>
      )}
      {warn ? <span className="text-[11px] text-warn font-semibold">{warn}</span> : c.trunk0 && !national && !props.disabled ? <span className="text-[11px] text-muted font-normal">{tx.hint0}</span> : null}
    </span>
  );
  // etiket <label> değil: içinde düğme olduğu için etikete tıklamak ülke listesini açmasın
  return props.label !== undefined ? <div className={`f ${props.className ?? ""}`}><span>{props.label}</span>{field}</div> : field;
}
