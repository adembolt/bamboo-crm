"use client";
import { useEffect, useState } from "react";
import { PhoneInput } from "@/components/phone-input";
import { fullName, initials } from "@/lib/format";
import { useT } from "@/lib/i18n/client";

export type PickedCustomer = { id: string; first_name: string; last_name: string; phone: string };

export function CustomerPicker(props: {
  value: PickedCustomer | null;
  onChange: (c: PickedCustomer | null) => void;
  onNew: (c: { first_name: string; last_name: string; phone: string } | null) => void;
}) {
  const tr = useT();
  const [q, setQ] = useState("");
  const [res, setRes] = useState<PickedCustomer[]>([]);
  const [mode, setMode] = useState<"search" | "new">("search");
  const [nc, setNc] = useState({ first_name: "", last_name: "", phone: "" });

  useEffect(() => {
    if (mode !== "search") return;
    const t = q.trim();
    const ctl = new AbortController();
    const id = setTimeout(async () => {
      if (t.length < 2) { setRes([]); return; }
      try {
        const r = await fetch(`/api/customers/search?q=${encodeURIComponent(t)}`, { signal: ctl.signal });
        if (r.ok) setRes(await r.json());
      } catch {}
    }, t.length < 2 ? 0 : 200);
    return () => { clearTimeout(id); ctl.abort(); };
  }, [q, mode]);

  useEffect(() => { props.onNew(mode === "new" ? nc : null); }, [mode, nc]); // eslint-disable-line react-hooks/exhaustive-deps

  if (props.value) {
    const c = props.value;
    return (
      <div className="flex items-center gap-3 rounded-xl bg-green-soft px-3 py-2">
        <span className="w-8 h-8 rounded-full bg-surface text-green grid place-items-center text-sm font-bold">{initials(c.first_name, c.last_name)}</span>
        <div className="min-w-0 flex-1"><div className="font-semibold truncate">{fullName(c)}</div><div className="text-xs text-muted">{c.phone}</div></div>
        <button type="button" className="btn ghost sm" onClick={() => props.onChange(null)}>{tr("Değiştir")}</button>
      </div>
    );
  }

  const startNew = () => {
    const t = q.trim();
    const digits = t.replace(/[^\d+]/g, "");
    if (digits.length >= 7 && /^[\d\s+()-]+$/.test(t)) setNc({ first_name: "", last_name: "", phone: digits });
    else { const [f, ...rest] = t.split(/\s+/); setNc({ first_name: f ?? "", last_name: rest.join(" "), phone: "" }); }
    setMode("new");
  };

  return (
    <div className="grid gap-2">
      {mode === "search" ? (
        <>
          <span className="inp"><input placeholder={tr("Müşteri adı, telefon veya kart")} value={q} onChange={(e) => setQ(e.target.value)} /></span>
          {q.trim().length >= 2 && (
            <div className="rounded-xl border border-line divide-y divide-line max-h-52 overflow-y-auto">
              {res.map((c) => (
                <button key={c.id} type="button" className="w-full text-left px-3 py-2 hover:bg-sunk flex items-center gap-2" onClick={() => props.onChange(c)}>
                  <span className="w-7 h-7 rounded-full bg-green-soft text-green grid place-items-center text-xs font-bold">{initials(c.first_name, c.last_name)}</span>
                  <span className="min-w-0"><span className="font-semibold text-sm block truncate">{fullName(c)}</span><span className="text-[11px] text-muted">{c.phone}</span></span>
                </button>
              ))}
              <button type="button" className="w-full text-left px-3 py-2 hover:bg-sunk text-sm text-green font-semibold" onClick={startNew}>＋ {tr("Yeni müşteri ekle")}: “{q.trim()}”</button>
            </div>
          )}
        </>
      ) : (
        <div className="grid gap-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="f">{tr("Ad")}<span className="inp"><input value={nc.first_name} onChange={(e) => setNc({ ...nc, first_name: e.target.value })} autoFocus /></span></label>
            <label className="f">{tr("Soyad")}<span className="inp"><input value={nc.last_name} onChange={(e) => setNc({ ...nc, last_name: e.target.value })} /></span></label>
            <PhoneInput label={tr("Telefon")} className="col-span-2" value={nc.phone} onChange={(v) => setNc({ ...nc, phone: v })} />
          </div>
          <button type="button" className="text-xs text-green font-semibold hover:underline justify-self-start" onClick={() => setMode("search")}>← {tr("Kayıtlı müşteri ara")}</button>
        </div>
      )}
    </div>
  );
}
