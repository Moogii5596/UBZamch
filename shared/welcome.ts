/**
 * Туршилтын жолоочид зориулсан анхны нээлтийн дэлгэц: апп юу хийдэг, нүүр дэлгэцэнд хэрхэн нэмэх, байршлыг яаж
 * ашигладаг. Цэвэр функцүүд (браузерийн мэдээллийг дуудагч дамжуулна).
 */

export const WELCOME_KEY = 'ubz.welcome.v1';

export type Platform = 'ios' | 'android' | 'other';

/** iPadOS 13+ нь «MacIntel» гэж өөрийгөө танилцуулдаг — мэдрэгчтэй бол iOS гэж үзнэ. */
export function detectPlatform(ua: string, platform: string, maxTouchPoints: number): Platform {
  if (/iPhone|iPad|iPod/i.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'other';
}

/** Нэг л удаа; /admin дээр болон автомат браузерт (дэлгэцийн зураг авагч, тест) харуулахгүй. */
export function shouldShowWelcome(o: { seen: boolean; pathname: string; automated: boolean }): boolean {
  return !o.seen && !o.automated && !o.pathname.startsWith('/admin');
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

/**
 * Байршлын тайлбар — кодын бодит үйлдэлтэй тохирсон: зай ба «Хүн байна уу?» төхөөрөмж дээрээ; яг координат
 * илгээгдэхгүй, зөвхөн ерөнхий бүс (heartbeat) болон жолооч өөрөө мэдээлэл / 24ц цэг нэмэх үед тухайн цэг.
 */
export const LOCATION_TEXT =
  'Байршил таны утсан дээр л ашиглагдана: зай тооцох, «Хүн байна уу?» асуултыг зогссон үед тань гаргах. Яг байршил серверт илгээгдэхгүй — зөвхөн ерөнхий бүс (жишээ нь «Сансар»), мөн та өөрөө мэдээлэл нэмбэл тухайн цэг.';

export const USAGE_TEXT =
  'Аппыг сайжруулахын тулд аль товч дарсныг нэргүйгээр бүртгэнэ. «Хуваарь» табын доод талын «Хэрэглээний статистик илгээх»-ийг унтраавал товчны бүртгэл болон ерөнхий бүс илгээгдэхгүй. Нэр, утасны дугаар шаардахгүй.';
