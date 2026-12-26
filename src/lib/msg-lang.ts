/* Müşteriye hangi dilde ve nasıl hitapla yazılacağı.
   - Dil kesin biliniyorsa (Kiril isim, Rusça/İngilizce seçili, Türk ismi + Türk numarası, yabancı numara…) tek dil.
   - Kesin değilse (ör. Türk numaralı ama Türk ismi olmayan müşteri) mesaj TR + EN + RU üç dilde, tek mesajda gider.
   - Türkçede hitap: "Ayşe Hanım" / "Ahmet Bey" (cinsiyet kayıtlıysa ya da isimden anlaşılıyorsa). */
import { fill, type Fill, type MsgLocale } from "@/lib/messages";

export type LangCust = { first_name?: string | null; last_name?: string | null; phone?: string | null; locale?: string | null; gender?: string | null; nationality?: string | null };

const norm = (s: string) => s.normalize("NFC").replace(/[İIı]/g, "i").toLowerCase()
  .replace(/ğ/g, "g").replace(/ş/g, "s").replace(/ç/g, "c").replace(/ö/g, "o").replace(/ü/g, "u").trim();
const F = new Set(("sevilay ayşe fatma emine hatice zeynep elif meryem şerife sultan zehra hülya esra özlem yasemin merve büşra kübra kubra sevgi sevim songül derya dilek ebru gamze gizem gül gülay gülşen gülten hande ilknur kader leyla melek nur nuray nurcan nurten öznur pınar sevda serap seda selin sibel şule tuba tuğba yeliz yıldız zerrin aslı aysel aynur aylin ayten bahar banu berna betül burcu burçin canan çiğdem damla deniz didem duygu ece eda emel esin eylül feride figen filiz funda gonca gülsüm hacer hilal ipek irem kevser lale melike melis meltem mine müge nazlı neslihan nesrin nihal oya özge özgü rabia saadet sabiha saniye selma sema semra serpil sinem şenay şeyma tülay tülin ümran yağmur zuhal nilay nisa sude ecrin defne azra beyza buse ceren dilara ezgi gökçe ilayda mehtap nermin perihan rukiye sevil tülin zübeyde birsu caneser canser dilay gülçin hanife hanım kezban mukaddes münevver nazife necla nevin nurhan nurşen reyhan safiye şükran türkan ülkü yüksel zümrüt inas nebahat gazel sevin hediye badiha aysu hasret raziye zinet seyma şeyma yağmur yagmur öykü oyku azize ruleyha rana sevinç berrin bilge birgül cemile dürdane emine esma fadime fidan gönül güler gülizar habibe hacer halime havva hayriye hediye hülya ıraz kamile kıymet lütfiye makbule mediha melahat meral müzeyyen nagehan necmiye nezahat nimet nur nuran pembe rahime remziye saliha sebahat semiha servet sevgül süheyla şaziye şengül şükriye tülay ümmühan vildan yeter zeliha zekiye zeynep beril cansu dilan ebrar elçin esra feyza gözde hazal ilkay ilknur kardelen melisa merve neşe nurgül pelin sena serra simge şebnem tuğçe ümran zeren aleyna asya berfin cemre dila duru eda elif helin ikra lina medine nehir öykü rümeysa sıla zehra belgin hamide aysun binnaz alara arzu ayla aysel ayşegül ayşen bengü berna birsen canan cansel dilşad ebru emel esen feyzan gülbahar gülnur gülsen hamiyet ilgın ipek jale kıvılç leman lerzan meltem mihriban müjgan nalan nazan nergis nilgün nurdan özden özlem pakize perihan rezzan sabahat sevtap sezen şenol tijen ülker yıldız zerrin").split(" ").map(norm));
const M = new Set(("mehmet mustafa ahmet ali hüseyin hasan ibrahim ismail osman yusuf murat ömer ramazan halil süleyman abdullah mahmut recep kemal salih fatih kadir emre burak serkan hakan orhan erkan erdal ercan cem can onur tolga volkan sinan selim selçuk serdar şükrü tuncay uğur ümit yaşar yavuz yunus zafer adem bayram bekir cengiz cihan cüneyt doğan engin enes eren ersin ertan ferhat fikret gökhan gürkan hamza harun ilker ilhan kaan kerem koray levent mert metin muhammed muhammet nihat oğuz okan ozan özgür rıza sedat semih şahin taner tayfun tarık turgut yasin yılmaz yiğit zeki baran berk berkay batuhan arda alp alper aydın barış bülent caner çağlar deniz doğukan efe egemen emin emir erol erhan eyüp faruk gökay hakkı haluk irfan kenan kubilay mesut necati nevzat oktay orçun ramis rüştü sabri sami savaş şenol tamer tuncer ulaş utku vedat veli yalçın ziya isa muhhamed abdulkadir talat samet çağatay cagatay haydar cenk rojhat doruk ihsan ihsan abdurrahman ahmet akın atilla aziz bahadır bilal burhan cafer celal cemal cevdet cumali dursun ekrem erdem ergün ertuğrul ethem fahri ferit fevzi gürsel hamdi hikmet hilmi hulusi idris ilyas kazım kudret lütfi mazhar mehmet melih memduh muammer muharrem münir naci nazım necdet nedim nejat nurettin nuri oğuzhan özcan rasim reşat rıfat sadık safa şakir şaban şevket tahsin talha tevfik turan ünal vahit yakup yücel zekeriya berkan eymen göktuğ kağan miraç poyraz taha tuna umut yağız aras ayaz kuzey çınar mertcan eray melcan sezgin ayhan ege zeyd ercan erhan ertan gökmen güven hayati ilkan kaya koray kutay murathan nazmi oğuzcan özkan sarp serhat sertaç sezer soner sungur tunç ufuk uğurcan yener yusuf").split(" ").map(norm));
const TR_CHARS = /[ğışçöüĞİŞÇÖÜ]/;
const FOREIGN = new Set(("anastasia anastasiya anna olga elena natalia natalya tatiana tatyana irina svetlana maria mariya marina ekaterina katerina yulia julia oksana alena alina victoria viktoria kristina daria darya polina ksenia nadia nadezhda lyudmila larisa galina valentina vera sofia sofiya alexandra aleksandra zita emma katie kate lynn diane monika sarah rachel susan karen linda helen julie jane lisa laura nicola michelle emily amy lucy sophie jessica rebecca claire louise joanne deborah tracy mandy sharon paul john david peter mark stephen steven michael james robert richard andrew chris christopher gary ian neil simon tony martin alex alexander dmitry dmitri sergey sergei andrey andrei ivan igor oleg vladimir nikolai yuri denis maxim artem roman pavel alexey aleksei mikhail viktor eva eve lyric norman leyla yoga").split(" "));
const RU_PHONE = /^\+(7|375|380|373|374|994|995|996|998|992|993|77)/;

const first = (c: LangCust) => norm((c.first_name ?? "").split(/\s+/)[0] ?? "");
const isTurkishName = (c: LangCust) => {
  const f = first(c);
  if (F.has(f) || M.has(f) || TR_CHARS.test(c.first_name ?? "")) return true;
  // Türkçe soyad yalnız ilk ad bilinen bir yabancı isim değilse sayılır (evlilikle Türk soyadı alan yabancılar)
  const ln = c.last_name ?? "";
  return !FOREIGN.has(f) && f.length > 1 && (TR_CHARS.test(ln) || /o[gğ]lu$/i.test(ln));
};

/** Kesin dil ya da (bilinmiyorsa) null */
export function confidentLocale(c: LangCust, explicit?: string | null): MsgLocale | null {
  const ex = (explicit ?? "").toLowerCase();
  if (ex.startsWith("tr")) return "tr";
  if (ex.startsWith("ru") || ex.startsWith("uk")) return "ru";
  if (ex.startsWith("en") || ex.startsWith("de")) return "en";
  const name = `${c.first_name ?? ""}${c.last_name ?? ""}`;
  if (/[\u0400-\u04FF]/.test(name)) return "ru";
  // Uyruğu Türk olarak kayıtlı müşteri (ör. Almanya'da yaşayan Türk, +49 numara) her zaman Türkçe alır — Adem'in isteği
  const nat = norm(c.nationality ?? "");
  if (nat === "tr" || nat.startsWith("turk") || nat.startsWith("turkiye")) return "tr";
  const phone = (c.phone ?? "").replace(/[^\d+]/g, "");
  const l = (c.locale ?? "").toLowerCase();
  if (l.startsWith("ru")) return "ru";                 // Rusça elle seçilmiş
  if (l.startsWith("en") && !phone.startsWith("+90")) return "en";
  if (RU_PHONE.test(phone)) return "ru";
  if (phone.startsWith("+90")) return isTurkishName(c) ? "tr" : (l.startsWith("en") ? "en" : null);
  if (phone && !isTurkishName(c)) return "en";          // yabancı numara, Türk ismi değil
  if (isTurkishName(c)) return "tr";
  return null;
}

export function genderOf(c: LangCust): "f" | "m" | null {
  const g = (c.gender ?? "").toLowerCase();
  if (g.startsWith("f") || g.startsWith("k")) return "f";
  if (g.startsWith("m") || g.startsWith("e")) return "m";
  const f = first(c);
  return F.has(f) ? "f" : M.has(f) ? "m" : null;
}

const cap = (s: string) => s.trim().toLocaleLowerCase("tr-TR").replace(/(^|[\s-])(\p{L})/gu, (_, a, b: string) => a + b.toLocaleUpperCase("tr-TR"));

/** Mesajdaki {ad}: TR → "Ayşe Hanım" / "Ahmet Bey"; diğer dillerde ilk ad */
export function addressName(c: LangCust, loc: MsgLocale) {
  const fn = cap((c.first_name ?? "").trim());
  if (loc !== "tr") return fn;
  const g = genderOf(c);
  if (g === "f") return `${fn} Hanım`;
  if (g === "m") return `${fn} Bey`;
  return [fn, cap(c.last_name ?? "")].filter(Boolean).join(" ");
}

const SIGN = /\n+(?:[^\n]*,\n)?[^\n]*Bamboo Beauty Lifes 🌿\s*$/;

/** Şablon(lar)dan son mesaj: dil kesinse tek dil, değilse TR + EN + RU */
export function buildMessage(tpl: (loc: MsgLocale) => string, c: LangCust, f: (loc: MsgLocale) => Omit<Fill, "ad">, explicit?: string | null) {
  const loc = confidentLocale(c, explicit);
  const one = (l: MsgLocale) => fill(tpl(l), { ...f(l), ad: addressName(c, l) } as Fill);
  if (loc) return { body: one(loc), locale: loc as MsgLocale | "multi" };
  const parts = (["tr", "en", "ru"] as MsgLocale[]).map((l, i, a) => (i < a.length - 1 ? one(l).replace(SIGN, "") : one(l)));
  return { body: parts.join("\n\n— — —\n\n"), locale: "multi" as const };
}
