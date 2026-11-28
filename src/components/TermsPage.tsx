import { BrandMark } from './Brand';
import { TERMS_DATE, TERMS_SECTIONS, TERMS_TITLE, TERMS_VERSION } from '../../shared/terms';

/** /terms — «Үйлчилгээний нөхцөл». Апп-ыг ачаалахгүй тусдаа хуудас (heartbeat, бүртгэл явахгүй). */
export function TermsPage() {
  const back = () => {
    if (window.history.length > 1) window.history.back();
    else window.location.assign('/');
  };
  return (
    <main className="mx-auto min-h-dvh max-w-xl bg-ink px-5 pb-10 pt-6 text-slate-200">
      <div className="flex items-center gap-3">
        <BrandMark size={32} />
        <h1 className="text-xl font-bold text-white">{TERMS_TITLE}</h1>
      </div>
      <p className="mt-1 text-[13px] tabular-nums text-slate-400">
        Хувилбар {TERMS_VERSION} · {TERMS_DATE}
      </p>
      {TERMS_SECTIONS.map((s) => (
        <section key={s.title} className="mt-6">
          <h2 className="text-base font-bold text-white">{s.title}</h2>
          {s.paragraphs.map((p) => (
            <p key={p} className="mt-2 text-[15px] leading-relaxed">
              {p}
            </p>
          ))}
        </section>
      ))}
      <button type="button" onClick={back} className="mt-8 flex h-14 w-full items-center justify-center rounded-2xl bg-paper text-base font-bold text-ink active:brightness-90">
        Буцах
      </button>
    </main>
  );
}
