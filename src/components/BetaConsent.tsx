import { BrandMark } from './Brand';
import { Check, EyeOff, Users } from './Icons';

interface Props {
  /** «Зөвшөөрөөд эхлэх» — үйлдлийн бүртгэл асна. */
  onAccept: () => void;
  /** «Бүртгэлгүйгээр үзэх» — бүртгэл унтраалттай, апп хэвийн ажиллана. */
  onDecline: () => void;
}

/** Анхны нээлтийн ил тод зөвшөөрлийн цонх: юу бүртгэх, юу бүртгэхгүйг энгийн үгээр. */
export function BetaConsent({ onAccept, onDecline }: Props) {
  return (
    <div className="fixed inset-0 z-[60] flex flex-col justify-end sm:justify-center" role="dialog" aria-modal="true" aria-labelledby="beta-consent-title">
      <div className="backdrop-in absolute inset-0 bg-black/70" aria-hidden />
      <div className="sheet-up glass-sheet pb-safe relative mx-auto w-full max-w-md overflow-y-auto rounded-t-[20px] sm:rounded-[20px] sm:border sm:border-white/[0.08]" style={{ maxHeight: '92dvh' }}>
        <div className="px-5 pb-5 pt-6">
          <div className="flex items-center gap-3">
            <BrandMark size={36} />
            <h2 id="beta-consent-title" className="text-lg font-bold leading-snug text-white">
              TaxiUrtuu — Хаалттай туршилт (Beta)
            </h2>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">Аппыг сайжруулахын тулд таны хэрхэн ашиглаж байгааг хармаар байна. Эхлэхээс өмнө ил тод хэлье.</p>

          <ul className="mt-4 divide-y divide-white/[0.08] border-y border-white/[0.08]">
            <li className="flex gap-3 py-3.5">
              <Check size={18} className="mt-0.5 shrink-0 text-hot" />
              <p className="text-[15px] leading-snug text-slate-200">
                <span className="font-semibold text-white">Юу бүртгэх вэ: </span>
                Аль товч, шүүлтүүр, пин дарсан болон апп ашигласан хугацаа (сайжруулах зорилгоор).
              </p>
            </li>
            <li className="flex gap-3 py-3.5">
              <EyeOff size={18} className="mt-0.5 shrink-0 text-slate-400" />
              <p className="text-[15px] leading-snug text-slate-200">
                <span className="font-semibold text-white">Юу бүртгэхгүй вэ: </span>
                Таны яг GPS хаяг, утасны дугаар, апп хаалттай үеийн хөдөлгөөнийг ОГТ бүртгэхгүй.
              </p>
            </li>
            <li className="flex gap-3 py-3.5">
              <Users size={18} className="mt-0.5 shrink-0 text-slate-400" />
              <p className="text-[15px] leading-snug text-slate-200">Зөвхөн 5–10 жолоочийн хаалттай туршилтад зориулав.</p>
            </li>
          </ul>

          <button type="button" onClick={onAccept} autoFocus className="mt-5 flex h-14 w-full items-center justify-center rounded-2xl bg-paper px-4 text-base font-bold text-ink active:brightness-90">
            Зөвшөөрөөд эхлэх
          </button>
          <button type="button" onClick={onDecline} className="mt-1 flex h-12 w-full items-center justify-center text-sm font-medium text-slate-400 underline decoration-white/20 underline-offset-4 active:text-slate-200">
            Бүртгэлгүйгээр үзэх
          </button>
        </div>
      </div>
    </div>
  );
}
