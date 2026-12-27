export type Lang = "tr" | "en" | "ru";
export const LANGS: Lang[] = ["tr", "en", "ru"];

const dict = {
  tr: {
    title: "Online Randevu",
    subtitle: "Bamboo Beauty Lifes · Beauty & Wellness · Marmaris",
    stepService: "Hizmet", stepStaff: "Uzman", stepTime: "Tarih & saat", stepDetails: "Bilgiler", stepDone: "Tamam",
    search: "Hizmet ara…", allCategories: "Tüm kategoriler", min: "dk",
    anyStaff: "Fark etmez", anyStaffHint: "Müsait olan ilk uzman",
    pickDate: "Tarih seçin", noSlots: "Bu gün için uygun saat yok.", loading: "Yükleniyor…",
    firstName: "Ad", lastName: "Soyad", phone: "Telefon", email: "E-posta (isteğe bağlı)", notes: "Not (isteğe bağlı)",
    consent: "Randevu hatırlatmaları için WhatsApp/SMS ile iletişime geçilmesini kabul ediyorum.",
    back: "Geri", next: "Devam", submit: "Randevu talebi gönder", sending: "Gönderiliyor…",
    summary: "Özet", total: "Fiyat",
    doneTitle: "Talebiniz alındı",
    doneApproval: "Salonumuz randevunuzu kısa süre içinde onaylayıp WhatsApp üzerinden bilgilendirecek.",
    doneConfirmed: "Randevunuz oluşturuldu. Sizi bekliyoruz!",
    newBooking: "Yeni randevu",
    closed: "Online randevu şu anda kapalı. Lütfen WhatsApp üzerinden yazın.",
    errPhone: "Geçerli bir telefon girin.", errName: "Adınızı girin.", errSlot: "Bu saat az önce doldu, lütfen başka bir saat seçin.", errGeneric: "Bir hata oluştu, lütfen tekrar deneyin.",
    weekdays: ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"],
    whatsapp: "WhatsApp ile yazın",
    chooseCategory: "Ne yaptırmak istersiniz?", heroText: "Kendinize ayırdığınız zaman burada başlıyor.", all: "Tümü", campaign: "Kampanya", nothing: "Aradığınız hizmet bulunamadı.", searchResults: "Arama sonuçları", chooseStaff: "Uzmanınızı seçin", pickTime: "Saat seçin", morning: "Sabah", afternoon: "Öğleden sonra", evening: "Akşam", today: "Bugün", tomorrow: "Yarın", nextFree: "En yakın uygun günü bul", months: ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"],
    duration: "Süre",
  },
  en: {
    title: "Online Booking",
    subtitle: "Bamboo Beauty Lifes · Beauty & Wellness · Marmaris",
    stepService: "Service", stepStaff: "Specialist", stepTime: "Date & time", stepDetails: "Your details", stepDone: "Done",
    search: "Search services…", allCategories: "All categories", min: "min",
    anyStaff: "No preference", anyStaffHint: "First available specialist",
    pickDate: "Choose a date", noSlots: "No available times on this day.", loading: "Loading…",
    firstName: "First name", lastName: "Last name", phone: "Phone", email: "Email (optional)", notes: "Note (optional)",
    consent: "I agree to be contacted via WhatsApp/SMS for appointment reminders.",
    back: "Back", next: "Continue", submit: "Send booking request", sending: "Sending…",
    summary: "Summary", total: "Price",
    doneTitle: "Request received",
    doneApproval: "Our beauty salon will confirm your appointment shortly and let you know via WhatsApp.",
    doneConfirmed: "Your appointment is booked. See you soon!",
    newBooking: "New booking",
    closed: "Online booking is currently closed. Please message us on WhatsApp.",
    errPhone: "Enter a valid phone number.", errName: "Enter your name.", errSlot: "This time slot has just been taken. Please choose another one.", errGeneric: "Something went wrong. Please try again.",
    weekdays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    whatsapp: "Message us on WhatsApp",
    chooseCategory: "What would you like to book?", heroText: "Your time for yourself starts here.", all: "All", campaign: "Offer", nothing: "No matching service found.", searchResults: "Search results", chooseStaff: "Choose your specialist", pickTime: "Choose a time", morning: "Morning", afternoon: "Afternoon", evening: "Evening", today: "Today", tomorrow: "Tomorrow", nextFree: "Find the next available day", months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    duration: "Duration",
  },
  ru: {
    title: "Онлайн-запись",
    subtitle: "Bamboo Beauty Lifes · Beauty & Wellness · Мармарис",
    stepService: "Услуга", stepStaff: "Специалист", stepTime: "Дата и время", stepDetails: "Ваши данные", stepDone: "Готово",
    search: "Поиск услуг…", allCategories: "Все категории", min: "мин",
    anyStaff: "Не важно", anyStaffHint: "Первый свободный специалист",
    pickDate: "Выберите дату", noSlots: "На этот день свободного времени нет.", loading: "Загрузка…",
    firstName: "Имя", lastName: "Фамилия", phone: "Телефон", email: "Email (необязательно)", notes: "Комментарий (необязательно)",
    consent: "Я согласен(-на) получать напоминания о записи через WhatsApp/SMS.",
    back: "Назад", next: "Далее", submit: "Отправить заявку", sending: "Отправка…",
    summary: "Сводка", total: "Стоимость",
    doneTitle: "Заявка получена",
    doneApproval: "Наш салон красоты подтвердит запись в ближайшее время и сообщит вам об этом в WhatsApp.",
    doneConfirmed: "Вы записаны. Ждём вас!",
    newBooking: "Новая запись",
    closed: "Онлайн-запись сейчас недоступна. Пожалуйста, напишите нам в WhatsApp.",
    errPhone: "Введите корректный номер телефона.", errName: "Введите имя.", errSlot: "Это время только что заняли, выберите другое.", errGeneric: "Произошла ошибка, попробуйте ещё раз.",
    weekdays: ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"],
    whatsapp: "Написать в WhatsApp",
    chooseCategory: "Что вас интересует?", heroText: "Время для себя начинается здесь.", all: "Все", campaign: "Акция", nothing: "Услуга не найдена.", searchResults: "Результаты поиска", chooseStaff: "Выберите специалиста", pickTime: "Выберите время", morning: "Утро", afternoon: "День", evening: "Вечер", today: "Сегодня", tomorrow: "Завтра", nextFree: "Найти ближайший свободный день", months: ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"],
    duration: "Длительность",
  },
} satisfies Record<Lang, Record<string, string | string[]>>;

export type Dict = (typeof dict)["tr"];
export function t(lang: Lang): Dict {
  return (dict[lang] ?? dict.tr) as Dict;
}

export function pickName(row: { name_tr: string; name_en?: string; name_ru?: string }, lang: Lang) {
  if (lang === "en" && row.name_en) return row.name_en;
  if (lang === "ru" && row.name_ru) return row.name_ru;
  return row.name_tr || row.name_en || "";
}

/** "23" → "23 yıllık deneyim", "10+" → "10+ yıllık deneyim"; boşsa hiç yazılmaz */
export function experienceText(exp: string | null | undefined, lang: Lang): string {
  const n = parseInt(exp ?? "", 10);
  if (!n) return "";
  if (lang === "tr") return `${exp} yıllık deneyim`;
  if (lang === "en") return `${exp} ${exp === "1" ? "year" : "years"} of experience`;
  if (exp!.endsWith("+")) return `Опыт более ${n} лет`;
  const word = n % 10 === 1 && n % 100 !== 11 ? "год" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "года" : "лет";
  return `Опыт ${n} ${word}`;
}

export function normalizeLang(v: string | undefined | null): Lang {
  return (LANGS as string[]).includes(v ?? "") ? (v as Lang) : "tr";
}
