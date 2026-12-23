"use client";
import { useState, useTransition } from "react";
import { submitReview } from "./actions";

/* Tek dokunuş: 4–5 yıldız → doğrudan Google yorum sayfası; 1–3 yıldız → yalnız bize gelen kısa not */
const T = {
  tr: { go: "Teşekkür ederiz! 💚 Google yorum sayfamıza yönlendiriliyorsunuz…", gbtn: "Google'da yorum yaz", lowAsk: "Üzgünüz. Neyi daha iyi yapabilirdik? (isteğe bağlı)", send: "Gönder", thanks: "Teşekkür ederiz! 💚", low: "Geri bildiriminiz doğrudan salon yöneticimize iletildi. Bir sonraki ziyaretinizde daha iyisini yapacağız.", err: "Gönderilemedi, lütfen tekrar deneyin." },
  en: { go: "Thank you! 💚 Taking you to our Google review page…", gbtn: "Write a Google review", lowAsk: "We're sorry. What could we have done better? (optional)", send: "Send", thanks: "Thank you! 💚", low: "Your feedback went straight to our salon manager. We'll do better on your next visit.", err: "Could not send, please try again." },
  ru: { go: "Спасибо! 💚 Переходим на страницу отзывов Google…", gbtn: "Оставить отзыв в Google", lowAsk: "Нам жаль. Что мы могли сделать лучше? (необязательно)", send: "Отправить", thanks: "Спасибо! 💚", low: "Ваш отзыв передан руководителю салона. В следующий раз мы сделаем лучше.", err: "Не удалось отправить, попробуйте ещё раз." },
};

export function ReviewForm({ token, lang, initial }: { token: string; lang: "tr" | "en" | "ru"; initial: { rating: number; body: string } | null }) {
  const tx = T[lang];
  const [rating, setRating] = useState(initial && initial.rating <= 3 ? initial.rating : 0);
  const [body, setBody] = useState(initial?.body ?? "");
  const [google, setGoogle] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();

  const pick = (n: number) => {
    setErr("");
    setRating(n);
    if (n >= 4) {
      start(async () => {
        const r = await submitReview(token, n, "");
        if (!r.ok) return setErr(tx.err);
        if (r.google) { setGoogle(r.google); window.location.href = r.google; } else setSent(true);
      });
    }
  };

  if (google) return (
    <div className="grid gap-3">
      <p className="font-semibold">{tx.go}</p>
      <a className="btn justify-self-start" href={google}>⭐ {tx.gbtn}</a>
    </div>
  );
  if (sent) return <div className="grid gap-2"><p className="text-lg font-bold">{tx.thanks}</p>{rating <= 3 && <p className="text-sm text-muted">{tx.low}</p>}</div>;

  return (
    <div className="grid gap-3">
      <div className="flex gap-1" role="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n}`} disabled={pending} onClick={() => pick(n)} className={`text-5xl leading-none transition-transform hover:scale-110 ${n <= rating ? "text-warn" : "text-muted/40"}`}>★</button>
        ))}
      </div>
      {rating > 0 && rating <= 3 && (
        <>
          <textarea className="inp min-h-[90px] p-2" value={body} onChange={(e) => setBody(e.target.value)} placeholder={tx.lowAsk} maxLength={2000} />
          <button className="btn" disabled={pending} onClick={() => start(async () => { const r = await submitReview(token, rating, body); if (r.ok) setSent(true); else setErr(tx.err); })}>{tx.send}</button>
        </>
      )}
      {err && <p className="pill bad">{err}</p>}
    </div>
  );
}
