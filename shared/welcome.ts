/**
 * Туршилтын жолоочид зориулсан анхны нээлтийн дэлгэц: апп юу хийдэг, нүүр дэлгэцэнд хэрхэн нэмэх, байршлыг яаж
 * ашигладаг. Цэвэр функцүүд (браузерийн мэдээллийг дуудагч дамжуулна).
 */


export type Platform = 'ios' | 'android' | 'other';

/** iPadOS 13+ нь «MacIntel» гэж өөрийгөө танилцуулдаг — мэдрэгчтэй бол iOS гэж үзнэ. */
export function detectPlatform(ua: string, platform: string, maxTouchPoints: number): Platform {
  if (/iPhone|iPad|iPod/i.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'other';
}

/**
 * Анхны нээлтийн дэлгэц хэрэгтэй эсэх: үйлчилгээний нөхцөлийн одоогийн хувилбарыг энэ төхөөрөмж зөвшөөрөөгүй бол
 * (анх удаа, эсвэл хувилбар солигдсон). /admin, /terms дээр болон автомат браузерт харуулахгүй.
 */
export function shouldShowWelcome(o: { acceptedTermsVersion: string | null; currentTermsVersion: string; pathname: string; automated: boolean }): boolean {
  if (o.automated || o.pathname.startsWith('/admin') || o.pathname.startsWith('/terms')) return false;
  return o.acceptedTermsVersion !== o.currentTermsVersion;
}

export const WELCOME_LINES = [
  'Эвент тарах, нислэг буух, шөнийн бүсүүд — хаана, хэзээ зорчигч гарахыг газрын зураг дээр харуулна.',
  '«Одоо очих шилдэг 3» — яг одоо хамгийн ашигтай газрууд, тийшээ хэдэн жолооч явж байгаатай нь.',
  'Очоод зогссон үедээ «Хүн байна уу?»-д нэг товшилтоор хариулж бусад жолоочид тусална.',
] as const;

export const INSTALL_STEPS: Record<Exclude<Platform, 'other'>, { title: string; steps: string }> = {
  android: { title: 'Android (Chrome)', steps: 'Баруун дээд ⋮ цэс → «Нүүр дэлгэцэнд нэмэх» эсвэл «Апп суулгах» → «Нэмэх».' },
  ios: { title: 'iPhone (Safari)', steps: 'Доод талын Хуваалцах товч (□↑) → «Нүүр дэлгэцэнд нэмэх» → «Нэмэх». Зөвхөн Safari-гаас ажиллана.' },
};

/** Танай платформыг эхэнд нь; бусад үед хоёуланг. */
export function installOrder(p: Platform): Exclude<Platform, 'other'>[] {
  return p === 'ios' ? ['ios', 'android'] : ['android', 'ios'];
}


