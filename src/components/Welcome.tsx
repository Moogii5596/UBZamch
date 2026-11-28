import { useState } from 'react';
import { BrandMark } from './Brand';
import { Check, Plus } from './Icons';
import { INSTALL_STEPS, WELCOME_LINES, installOrder, type Platform } from '../../shared/welcome';
import { TERMS_PATH, TERMS_TITLE, TERMS_VERSION } from '../../shared/terms';

interface Props {
  platform: Platform;
  /** Нүүр дэлгэцээс (PWA) нээгдсэн бол суулгах заавар харуулахгүй. */
  installed: boolean;
  /** Өмнө нь хуучин хувилбарыг зөвшөөрсөн (нөхцөл шинэчлэгдсэн) бол дээр нь тайлбар мөр гарна. */
  termsUpdated?: boolean;
  /** «Эхлэх» — зөвхөн нөхцөлийг зөвшөөрсний дараа идэвхтэй. */
  onStart: () => void;
}

/** Туршилтын жолоочийн анхны нээлт: юу хийдэг (3 мөр), нүүр дэлгэцэнд нэмэх, үйлчилгээний нөхцөлийг зөвшөөрөх. */
export function Welcome({ platform, installed, termsUpdated = false, onStart }: Props) {
  const [agreed, setAgreed] = useState(false);
  return (
    <div className="fixed inset-0 z-[60] flex flex-col justify-end sm:justify-center" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div className="backdrop-in absolute inset-0 bg-black/70" aria-hidden />
      <div className="sheet-up glass-sheet pb-safe relative mx-auto w-full max-w-md overflow-y-auto rounded-t-[20px] sm:rounded-[20px] sm:border sm:border-white/[0.08]" style={{ maxHeight: '92dvh' }}>
        <div className="px-5 pb-5 pt-6">
          <div className="flex items-center gap-3">
            <BrandMark size={36} />
            <h2 id="welcome-title" className="text-lg font-bold leading-snug text-white">
              TaxiUrtuu-д тавтай морил
            </h2>
          </div>

          <ul className="mt-4 space-y-2.5">
            {WELCOME_LINES.map((line) => (
              <li key={line} className="flex gap-2.5 text-[15px] leading-snug text-slate-200">
                <Check size={18} strokeWidth={2} className="mt-0.5 shrink-0 text-hot" aria-hidden />
                {line}
              </li>
            ))}
          </ul>

          {!installed && (
            <div className="mt-5 rounded-2xl bg-ink/60 p-3.5">
              <p className="flex items-center gap-2 text-[14px] font-bold text-white">
                <Plus size={16} strokeWidth={2} aria-hidden /> Нүүр дэлгэцэнд нэмэх
              </p>
              <dl className="mt-2 space-y-2">
                {installOrder(platform).map((p) => (
                  <div key={p}>
                    <dt className="text-[13px] font-semibold text-slate-300">{INSTALL_STEPS[p].title}</dt>
                    <dd className="text-[13px] leading-snug text-slate-400">{INSTALL_STEPS[p].steps}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}


          {termsUpdated && (
            <p className="mt-5 rounded-xl bg-ink/60 px-3 py-2 text-[13px] leading-snug text-slate-300">
              {TERMS_TITLE} шинэчлэгдлээ (хувилбар {TERMS_VERSION}). Үргэлжлүүлэхийн тулд дахин зөвшөөрнө үү.
            </p>
          )}

          <label className="mt-5 flex min-h-12 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="h-6 w-6 shrink-0 accent-[#10B981]"
            />
            <span className="text-[15px] leading-snug text-slate-200">
              <a href={TERMS_PATH} className="font-semibold text-white underline underline-offset-2">
                Үйлчилгээний нөхцөл
              </a>
              ийг зөвшөөрч байна
            </span>
          </label>

          <button
            type="button"
            onClick={onStart}
            disabled={!agreed}
            className="mt-3 flex h-14 w-full items-center justify-center rounded-2xl bg-paper px-4 text-base font-bold text-ink active:brightness-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Эхлэх
          </button>
        </div>
      </div>
    </div>
  );
}
