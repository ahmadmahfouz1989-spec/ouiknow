import type { Stage } from "@/lib/journey";

/**
 * Ready follow-up messages for the journey page, in the person's own
 * language (not the admin's), so they live here rather than in the
 * admin's translations. The admin edits them before sending.
 * Placeholders: {name} {admin} {service} {link}
 */
const WHATSAPP: Record<Stage, { en: string; ar: string }> = {
  no_basics: {
    en: "Hi {name}, this is {admin} from ouiKnow 👋 Thanks for signing up! Are you looking for help (a nanny, delivery, home maintenance…) or would you like to offer your services? I can help you get set up in two minutes.",
    ar: "مرحبا {name}، معك {admin} من ouiKnow 👋 شكرًا لتسجيلك! هل تبحث عن خدمة (مربية، توصيل، صيانة منزلية…) أم تريد أن تقدّم خدماتك؟ بإمكاني مساعدتك في الإعداد خلال دقيقتين.",
  },
  no_profile: {
    en: "Hi {name}, this is {admin} from ouiKnow 👋 Thanks for signing up! Are you looking for help (a nanny, delivery, home maintenance…) or would you like to offer your services? I can help you get set up in two minutes.",
    ar: "مرحبا {name}، معك {admin} من ouiKnow 👋 شكرًا لتسجيلك! هل تبحث عن خدمة (مربية، توصيل، صيانة منزلية…) أم تريد أن تقدّم خدماتك؟ بإمكاني مساعدتك في الإعداد خلال دقيقتين.",
  },
  draft: {
    en: "Hi {name}, this is {admin} from ouiKnow. Your {service} profile is almost ready: it only needs a few details to go live and start getting customers. Can I help you finish it? {link}",
    ar: "مرحبا {name}، معك {admin} من ouiKnow. ملفك في {service} شبه جاهز، ينقصه بعض التفاصيل ليظهر للزبائن ويبدأ بتلقي الطلبات. هل أساعدك على إكماله؟ {link}",
  },
  in_review: {
    en: "Hi {name}, thanks for creating your {service} profile on ouiKnow! We're reviewing it now and will let you know as soon as it's live.",
    ar: "مرحبا {name}، شكرًا لإنشاء ملفك في {service} على ouiKnow! نراجعه الآن وسنخبرك فور ظهوره.",
  },
  rejected: {
    en: "Hi {name}, this is {admin} from ouiKnow. Your {service} profile needs a few changes before it can go live. Can I help you fix it? {link}",
    ar: "مرحبا {name}، معك {admin} من ouiKnow. ملفك في {service} يحتاج بعض التعديلات قبل أن يظهر. هل أساعدك على تعديله؟ {link}",
  },
  live_quiet: {
    en: "Hi {name}, your {service} profile on ouiKnow is live 🎉 Tip: a clear photo and a short description bring more customers. Share your profile with friends and family too: {link}",
    ar: "مرحبا {name}، ملفك في {service} على ouiKnow ظاهر الآن 🎉 نصيحة: صورة واضحة ووصف قصير يجلبان زبائن أكثر. شارك ملفك مع أصدقائك وعائلتك أيضًا: {link}",
  },
  live_engaged: {
    en: "Hi {name}, this is {admin} from ouiKnow. How is it going with customers so far? We'd love your feedback.",
    ar: "مرحبا {name}، معك {admin} من ouiKnow. كيف تجري الأمور مع الزبائن حتى الآن؟ يهمّنا رأيك.",
  },
  customer_browsing: {
    en: "Hi {name}, this is {admin} from ouiKnow. Did you find what you were looking for? Tell me what you need and I'll help you find the right person.",
    ar: "مرحبا {name}، معك {admin} من ouiKnow. هل وجدت ما تبحث عنه؟ أخبرني ماذا تحتاج وسأساعدك في إيجاد الشخص المناسب.",
  },
  customer_engaged: {
    en: "Hi {name}, this is {admin} from ouiKnow. How was your experience so far? Any feedback helps us a lot.",
    ar: "مرحبا {name}، معك {admin} من ouiKnow. كيف كانت تجربتك حتى الآن؟ أي ملاحظة تساعدنا كثيرًا.",
  },
};

export function whatsappTemplate(
  stage: Stage,
  language: string | null,
  values: { name: string | null; admin: string; service: string | null; link: string | null },
): string {
  const lang = language === "ar" ? "ar" : "en";
  return WHATSAPP[stage][lang]
    .replace("{name}", values.name?.trim().split(/\s+/)[0] ?? "")
    .replace("{admin}", values.admin)
    .replace("{service}", values.service ?? "ouiKnow")
    .replace("{link}", values.link ?? "")
    .replace(/\s+$/, "")
    .replace(/ {2,}/g, " ")
    .replace(/مرحبا ،/, "مرحبا،")
    .replace(/^Hi ,/, "Hi,");
}

/** In-app message presets for a whole list: one text, so both languages. */
export const MESSAGE_PRESETS: { key: string; title: string; body: string }[] = [
  {
    key: "finish",
    title: "Your profile is almost ready · ملفك شبه جاهز",
    body: "Finish your profile on ouiKnow so customers can find you. It takes two minutes.\n\nأكمل ملفك على ouiKnow ليجدك الزبائن. يستغرق الأمر دقيقتين.",
  },
  {
    key: "start",
    title: "Welcome to ouiKnow · أهلًا بك في ouiKnow",
    body: "Find trusted help near you, or offer your own services and get customers.\n\nابحث عن خدمة موثوقة بالقرب منك، أو قدّم خدماتك واحصل على زبائن.",
  },
  {
    key: "back",
    title: "We miss you · اشتقنا لك",
    body: "New providers and services joined ouiKnow this week. Come take a look!\n\nانضم مقدمو خدمات جدد إلى ouiKnow هذا الأسبوع. تعال وألقِ نظرة!",
  },
];
