/* Bamboo Beauty Lifes — WhatsApp yazışma üslubu (Adem ile kurulan marka kuralları).
   Şablon varsayılanları, Claude istemleri ve şablon editöründeki üslup kontrolü buradan beslenir. */
import type { MsgKind, MsgLocale } from "@/lib/messages";

export const BRAND_NAME = "Bamboo Beauty Lifes";
export const BRAND_SIGN = `${BRAND_NAME} 🌿`;
export const BRAND_EMOJIS = ["🌸", "✨", "💚", "🌿"] as const;
export const CLOSING: Record<MsgLocale, string> = { tr: "Sevgilerimizle,", en: "Warm regards,", ru: "С теплом," };

/** Claude'a verilen üslup kuralları (kişiselleştirme, kampanya çevirisi) */
export const BRAND_VOICE_RULES = `Bamboo Beauty Lifes WhatsApp style (strict):
- Premium beauty & wellness salon in Marmaris ("Beauty & Wellness"); never call it a spa or a hairdresser. Collective, warm, professional "we" voice; never salesy or pushy.
- Short separate paragraphs (1–3 sentences each), one idea per paragraph, separated by a blank line — never one dense block.
- Order: greeting line with 🌸 → thanks / acknowledgement → the information (start each list line with "✨", e.g. "✨ {service}") → a gentle collaborative question on its own line → sign-off.
- Sign-off on its own lines after a blank line: a closing word (TR "Sevgilerimizle," / EN "Warm regards," / RU "С теплом,") then exactly "Bamboo Beauty Lifes 🌿" as the very last line. Every message ends with "Bamboo Beauty Lifes 🌿".
- At least 3 emojis, only from 🌸 ✨ 💚 🌿 (🌸 greeting, ✨ options/good news, 💚 warmth/care, 🌿 signature). No other emojis.
- Turkish: never use the curt word "Anladık"; use warmer phrases ("Not aldık, teşekkür ederiz").
- Never mention or suggest HIFU, Botox, fillers or any medical procedure unless it is already in the draft. Never invent prices, discounts, dates or medical claims.`;

/** Üslup kontrolü: editörde ve kampanya formunda uyarı olarak gösterilir */
export function styleIssues(text: string, locale: MsgLocale = "tr"): string[] {
  const out: string[] = [];
  const t = text.trim();
  if (!t) return out;
  const lines = t.split("\n").map((l) => l.trim());
  if (lines[lines.length - 1] !== BRAND_SIGN) out.push("Son satır “Bamboo Beauty Lifes 🌿” olmalı");
  const emojis = t.match(/\p{Extended_Pictographic}/gu) ?? [];
  const brand = emojis.filter((e) => (BRAND_EMOJIS as readonly string[]).includes(e));
  if (brand.length < 3) out.push("En az 3 marka emojisi (🌸 ✨ 💚 🌿)");
  const off = [...new Set(emojis.filter((e) => !(BRAND_EMOJIS as readonly string[]).includes(e)))];
  if (off.length) out.push(`Marka dışı emoji: ${off.join(" ")}`);
  if (!/\n\s*\n/.test(t)) out.push("Kısa paragraflara bölün (aralarda boş satır)");
  if (lines.some((l) => l.length > 320)) out.push("Çok uzun paragraf var");
  if (locale === "tr" && /(^|[\s.,!])anladık([\s.,!]|$)/i.test(t)) out.push("“Anladık” yerine daha sıcak bir ifade kullanın");
  if (/\b(hifu|botoks|botox|dolgu|filler)\b/i.test(t)) out.push("HIFU / botoks / dolgu şablonda geçmemeli (Adem onayı gerekir)");
  return out;
}

/** Varsayılan şablonlar — Ayarlar'da "Bamboo üslubunu yükle" ile geri getirilir */
export const DEFAULT_TEMPLATES: Record<MsgKind, Record<MsgLocale, string>> = {
  holiday_christmas: {
    tr: `Merhaba {ad} 🌸\n\nMutlu Noeller 🎄✨\n\nSevdiklerinizle birlikte sıcacık ve huzurlu bir Noel geçirmenizi dileriz. Bamboo ailesinin bir parçası olduğunuz için teşekkür ederiz 💚\n\nSevgilerimizle,\nBamboo Beauty Lifes 🌿`,
    en: `Hello {ad} 🌸\n\nMerry Christmas 🎄✨\n\nWishing you a warm and peaceful Christmas surrounded by your loved ones. Thank you for being part of the Bamboo family 💚\n\nWarm regards,\nBamboo Beauty Lifes 🌿`,
    ru: `Здравствуйте, {ad} 🌸\n\nС Рождеством 🎄✨\n\nЖелаем вам тёплого и спокойного Рождества в кругу близких. Спасибо, что вы с нами 💚\n\nС теплом,\nBamboo Beauty Lifes 🌿`,
  },
  holiday_orthodox: {
    tr: `Merhaba {ad} 🌸\n\nNoeliniz kutlu olsun 🎄✨\n\nSevdiklerinizle birlikte sıcaklık, ışık ve mutluluk dolu bir bayram dileriz. Bizimle olduğunuz için teşekkür ederiz 💚\n\nSevgilerimizle,\nBamboo Beauty Lifes 🌿`,
    en: `Hello {ad} 🌸\n\nMerry Orthodox Christmas 🎄✨\n\nWishing you warmth, light and joy with your loved ones. Thank you for being with us 💚\n\nWarm regards,\nBamboo Beauty Lifes 🌿`,
    ru: `Здравствуйте, {ad} 🌸\n\nС Рождеством Христовым 🎄✨\n\nЖелаем вам тепла, света и радости в кругу близких. Спасибо, что вы с нами 💚\n\nС теплом,\nBamboo Beauty Lifes 🌿`,
  },
  holiday_newyear: {
    tr: `Merhaba {ad} 🌸

✨ Yeni yılınız kutlu olsun

{yil} yılının size sağlık, huzur ve güzelliklerle dolu geçmesini dileriz. Sizi ağırlamak bizim için her zaman çok kıymetli 💚

Sevgilerimizle,
Bamboo Beauty Lifes 🌿`,
    en: `Hello {ad} 🌸

✨ Happy New Year

We wish you a {yil} full of health, calm and beautiful moments. Welcoming you is always a real pleasure for us 💚

Warm regards,
Bamboo Beauty Lifes 🌿`,
    ru: `Здравствуйте, {ad} 🌸

✨ С Новым годом

Желаем вам, чтобы {yil} год был наполнен здоровьем, гармонией и красотой. Нам всегда очень приятно вас принимать 💚

С теплом,
Bamboo Beauty Lifes 🌿`,
  },
  holiday_valentine: {
    tr: `Merhaba {ad} 🌸

Sevgililer Gününüz kutlu olsun 💚

✨ Sevginin ve güzelliğin hep yanınızda olmasını dileriz

Sevgilerimizle,
Bamboo Beauty Lifes 🌿`,
    en: `Hello {ad} 🌸

Happy Valentine's Day 💚

✨ Wishing you a day full of love and beautiful moments

Warm regards,
Bamboo Beauty Lifes 🌿`,
    ru: `Здравствуйте, {ad} 🌸

С Днём всех влюблённых 💚

✨ Пусть любовь и красота всегда будут рядом с вами

С теплом,
Bamboo Beauty Lifes 🌿`,
  },
  holiday_womens: {
    tr: `Merhaba {ad} 🌸

8 Mart Dünya Kadınlar Gününüz kutlu olsun 💚

✨ Güçlü, zarif ve ilham veren tüm kadınlara sevgi ve saygılarımızla

Sevgilerimizle,
Bamboo Beauty Lifes 🌿`,
    en: `Hello {ad} 🌸

Happy International Women's Day 💚

✨ With love and respect to every strong, graceful and inspiring woman

Warm regards,
Bamboo Beauty Lifes 🌿`,
    ru: `Здравствуйте, {ad} 🌸

Поздравляем вас с 8 Марта 💚

✨ Желаем весенней радости, вдохновения и красоты каждый день

С теплом,
Bamboo Beauty Lifes 🌿`,
  },
  holiday_mothers: {
    tr: `Merhaba {ad} 🌸

Anneler Gününüz kutlu olsun 💚

✨ Sevginiz ve emeğiniz için teşekkür eder, size huzur dolu güzel bir gün dileriz

Sevgilerimizle,
Bamboo Beauty Lifes 🌿`,
    en: `Hello {ad} 🌸

Happy Mother's Day 💚

✨ Thank you for all your love and care — we wish you a calm and beautiful day

Warm regards,
Bamboo Beauty Lifes 🌿`,
    ru: `Здравствуйте, {ad} 🌸

С Днём матери 💚

✨ Спасибо за вашу любовь и заботу — желаем вам спокойного и прекрасного дня

С теплом,
Bamboo Beauty Lifes 🌿`,
  },
  holiday_ramazan: {
    tr: `Merhaba {ad} 🌸

✨ Ramazan Bayramınız mübarek olsun

Sevdiklerinizle birlikte sağlık, huzur ve mutluluk dolu bir bayram geçirmenizi dileriz 💚

Sevgilerimizle,
Bamboo Beauty Lifes 🌿`,
    en: `Hello {ad} 🌸

✨ Eid Mubarak

We wish you a joyful holiday full of health and peace with your loved ones 💚

Warm regards,
Bamboo Beauty Lifes 🌿`,
    ru: `Здравствуйте, {ad} 🌸

✨ Поздравляем вас с праздником Рамазан-байрам

Желаем здоровья, мира и радости вам и вашим близким 💚

С теплом,
Bamboo Beauty Lifes 🌿`,
  },
  holiday_kurban: {
    tr: `Merhaba {ad} 🌸

✨ Kurban Bayramınız mübarek olsun

Sevdiklerinizle birlikte sağlık, huzur ve mutluluk dolu bir bayram geçirmenizi dileriz 💚

Sevgilerimizle,
Bamboo Beauty Lifes 🌿`,
    en: `Hello {ad} 🌸

✨ Eid al-Adha Mubarak

We wish you a joyful holiday full of health and peace with your loved ones 💚

Warm regards,
Bamboo Beauty Lifes 🌿`,
    ru: `Здравствуйте, {ad} 🌸

✨ Поздравляем вас с праздником Курбан-байрам

Желаем здоровья, мира и радости вам и вашим близким 💚

С теплом,
Bamboo Beauty Lifes 🌿`,
  },
  rescheduled: {
    tr: `Merhaba {ad} 🌸

Randevunuz güncellendi

✨ {tarih}, saat {saat}
✨ {hizmetler}
✨ Uzmanınız: {personel}

Sizi bekliyoruz 💚 Bu saat size uymuyorsa bu mesaja yazmanız yeterli.

Sevgilerimizle,
Bamboo Beauty Lifes 🌿`,
    en: `Hello {ad} 🌸

Your appointment has been updated

✨ {tarih} at {saat}
✨ {hizmetler}
✨ Your specialist: {personel}

We look forward to welcoming you 💚 If this time doesn't suit you, simply reply to this message.

Warm regards,
Bamboo Beauty Lifes 🌿`,
    ru: `Здравствуйте, {ad} 🌸

Ваша запись обновлена

✨ {tarih}, в {saat}
✨ {hizmetler}
✨ Ваш специалист: {personel}

Ждём вас 💚 Если это время вам не подходит, просто ответьте на это сообщение.

С теплом,
Bamboo Beauty Lifes 🌿`,
  },
  created: {
    tr: `Merhaba {ad} 🌸

Randevunuz oluşturuldu

✨ {tarih}, saat {saat}
✨ {hizmetler}
✨ Uzmanınız: {personel}

Sizi bekliyoruz 💚 Bir değişiklik gerekirse bu mesaja yazmanız yeterli.

Sevgilerimizle,
Bamboo Beauty Lifes 🌿`,
    en: `Hello {ad} 🌸

Your appointment has been booked

✨ {tarih} at {saat}
✨ {hizmetler}
✨ Your specialist: {personel}

We look forward to welcoming you 💚 If anything changes, simply reply to this message.

Warm regards,
Bamboo Beauty Lifes 🌿`,
    ru: `Здравствуйте, {ad} 🌸

Вы записаны

✨ {tarih}, в {saat}
✨ {hizmetler}
✨ Ваш специалист: {personel}

Ждём вас 💚 Если планы изменятся, просто ответьте на это сообщение.

С теплом,
Bamboo Beauty Lifes 🌿`,
  },
  cancelled: {
    tr: `Merhaba {ad} 🌸

{tarih}, saat {saat} randevunuz iptal edildi.

✨ Size uygun yeni bir saat ayarlamak isterseniz bu mesaja yazmanız ya da online randevu sayfamızı kullanmanız yeterli
{randevu_link}

Sevgilerimizle,
Bamboo Beauty Lifes 🌿`,
    en: `Hello {ad} 🌸

Your appointment on {tarih} at {saat} has been cancelled.

✨ If you'd like a new time, simply reply to this message or book online
{randevu_link}

Warm regards,
Bamboo Beauty Lifes 🌿`,
    ru: `Здравствуйте, {ad} 🌸

Ваша запись на {tarih}, в {saat} отменена.

✨ Если захотите выбрать новое время, просто ответьте на это сообщение или запишитесь онлайн
{randevu_link}

С теплом,
Bamboo Beauty Lifes 🌿`,
  },
  rebook: {
    tr: `Merhaba {ad} 🌸

Dün iptal olan randevunuz için sizi yeniden ağırlamayı çok isteriz 💚

✨ Size uygun bir gün ve saat seçmek için bu mesaja yazabilir ya da online randevu sayfamızı kullanabilirsiniz
{randevu_link}

Sevgilerimizle,
Bamboo Beauty Lifes 🌿`,
    en: `Hello {ad} 🌸

We'd love to welcome you back after yesterday's cancelled appointment 💚

✨ To choose a day and time that suits you, simply reply to this message or book online
{randevu_link}

Warm regards,
Bamboo Beauty Lifes 🌿`,
    ru: `Здравствуйте, {ad} 🌸

Будем рады видеть вас снова после вчерашней отменённой записи 💚

✨ Чтобы выбрать удобные день и время, просто ответьте на это сообщение или запишитесь онлайн
{randevu_link}

С теплом,
Bamboo Beauty Lifes 🌿`,
  },
  online_confirmed: {
    tr: `Merhaba {ad} 🌸

Online randevu talebiniz onaylandı

✨ {tarih}, saat {saat}
✨ {hizmetler}
✨ Uzmanınız: {personel}

Sizi bekliyoruz 💚 Bir değişiklik gerekirse bu mesaja yazmanız yeterli.

Sevgilerimizle,
Bamboo Beauty Lifes 🌿`,
    en: `Hello {ad} 🌸

Your online booking has been confirmed

✨ {tarih} at {saat}
✨ {hizmetler}
✨ Your specialist: {personel}

We look forward to welcoming you 💚 If anything changes, simply reply to this message.

Warm regards,
Bamboo Beauty Lifes 🌿`,
    ru: `Здравствуйте, {ad} 🌸

Ваша онлайн-запись подтверждена

✨ {tarih}, в {saat}
✨ {hizmetler}
✨ Ваш специалист: {personel}

Ждём вас 💚 Если планы изменятся, просто ответьте на это сообщение.

С теплом,
Bamboo Beauty Lifes 🌿`,
  },
  reminder: {
    tr: `Merhaba {ad} 🌸

{tarih}, saat {saat} için randevunuzu hatırlatmak isteriz

✨ {hizmetler}
✨ Uzmanınız: {personel}

Bir değişiklik gerekirse bu mesaja yazmanız yeterli; size en uygun saati birlikte ayarlarız 💚

Sevgilerimizle,
Bamboo Beauty Lifes 🌿`,
    en: `Hello {ad} 🌸

We'd like to remind you of your appointment on {tarih} at {saat}

✨ {hizmetler}
✨ Your specialist: {personel}

If anything changes, simply reply to this message and we'll find the best time for you together 💚

Warm regards,
Bamboo Beauty Lifes 🌿`,
    ru: `Здравствуйте, {ad} 🌸

Напоминаем о вашей записи: {tarih}, в {saat}

✨ {hizmetler}
✨ Ваш специалист: {personel}

Если планы изменятся, просто ответьте на это сообщение — мы вместе подберём удобное время 💚

С теплом,
Bamboo Beauty Lifes 🌿`,
  },
  thanks: {
    tr: `Merhaba {ad} 🌸

Bugün bizi tercih ettiğiniz için çok teşekkür ederiz; sizi ağırlamak bizim için büyük bir mutluluktu 💚

✨ Deneyiminizi birkaç saniyede puanlamak isterseniz bağlantınız burada
{yorum_link}

Görüşleriniz, size her ziyarette daha iyi hizmet vermemize yardımcı oluyor.

Sevgilerimizle,
Bamboo Beauty Lifes 🌿`,
    en: `Hello {ad} 🌸

Thank you so much for choosing us today — it was a real pleasure to welcome you 💚

✨ If you'd like to rate your experience, it only takes a few seconds
{yorum_link}

Your feedback helps us make every visit even better for you.

Warm regards,
Bamboo Beauty Lifes 🌿`,
    ru: `Здравствуйте, {ad} 🌸

Большое спасибо, что выбрали нас сегодня — нам было очень приятно вас принимать 💚

✨ Если хотите оценить визит, это займёт всего несколько секунд
{yorum_link}

Ваше мнение помогает нам делать каждый визит ещё лучше.

С теплом,
Bamboo Beauty Lifes 🌿`,
  },
  birthday: {
    tr: `Mutlu yıllar {ad} 🌸

Yeni yaşınızın sağlık, huzur ve güzelliklerle dolu olmasını dileriz 💚

✨ Doğum gününüze özel, bu ay içinde tüm bakımlarımızda %10 indirimle sizi ağırlamaktan mutluluk duyarız

Size uygun bir gün ve saat ayarlamamızı ister misiniz?

Sevgilerimizle,
Bamboo Beauty Lifes 🌿`,
    en: `Happy birthday, {ad} 🌸

We wish you a new year full of health, calm and beautiful moments 💚

✨ To celebrate, we'd be delighted to welcome you with 10% off all our treatments this month

Would you like us to find a day and time that suits you?

Warm regards,
Bamboo Beauty Lifes 🌿`,
    ru: `С днём рождения, {ad} 🌸

Желаем вам года, наполненного здоровьем, гармонией и красотой 💚

✨ В честь праздника будем рады видеть вас со скидкой 10% на все процедуры в этом месяце

Подобрать для вас удобный день и время?

С теплом,
Bamboo Beauty Lifes 🌿`,
  },
  winback: {
    tr: `Merhaba {ad} 🌸

Sizi en son {son_ziyaret} tarihinde ağırlamıştık; sizi yeniden aramızda görmeyi çok isteriz 💚

✨ Bakım rutininize kaldığınız yerden devam etmek isterseniz, size uygun bir zamanı birlikte planlayabiliriz

Hangi gün ve saat sizin için daha uygun olur?

Sevgilerimizle,
Bamboo Beauty Lifes 🌿`,
    en: `Hello {ad} 🌸

Your last visit with us was on {son_ziyaret} — we'd love to welcome you back 💚

✨ If you'd like to continue your care routine, we'd be happy to plan a time that suits you

Which day and time would work best for you?

Warm regards,
Bamboo Beauty Lifes 🌿`,
    ru: `Здравствуйте, {ad} 🌸

Ваш последний визит к нам был {son_ziyaret} — мы будем рады видеть вас снова 💚

✨ Если захотите продолжить уход, мы с удовольствием подберём удобное для вас время

Какой день и время вам подойдут?

С теплом,
Bamboo Beauty Lifes 🌿`,
  },
};

/** Form / bakım rehberi gibi panelden açılan WhatsApp metinleri için ortak kalıp */
export function brandMessage(locale: MsgLocale, parts: { greet: string; body: string[]; ask?: string }) {
  return [parts.greet, ...parts.body, ...(parts.ask ? [parts.ask] : []), `${CLOSING[locale]}\n${BRAND_SIGN}`].join("\n\n");
}
