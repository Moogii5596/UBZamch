import { useEffect } from 'react';
import { Check, Plane, X } from './Icons';
import { PROMPT_TIMEOUT_MS, type CrowdAnswer } from '../../shared/crowdReports';

export interface CrowdPromptData {
  key: string;
  targetId: string;
  name: string;
  /** Нисэх буудал дээр, ойрын нислэг олдсон бол «Нислэг саатсан» товч гарна. */
  delayFlightNo: string | null;
}

interface Props {
  prompt: CrowdPromptData;
  onAnswer: (answer: CrowdAnswer) => void;
  onDismiss: () => void;
}

/**
 * «Хүн байна уу?» — цэгт ~300 м ойртоход гарах жижиг, хаалт үүсгэдэггүй асуулт (газрын зураг ажилласаар).
 * 20 секундын дараа өөрөө хаагдана; доорх зурвас үлдсэн хугацааг харуулна.
 */
export function CrowdPrompt({ prompt, onAnswer, onDismiss }: Props) {
  useEffect(() => {
    const id = window.setTimeout(onDismiss, PROMPT_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [prompt.key, onDismiss]);

  const btn = 'flex h-12 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-[15px] font-bold active:brightness-90';
  return (
    <section role="status" aria-live="polite" aria-label={`Хүн байна уу? — ${prompt.name}`} className="toast-in glass pointer-events-auto mx-3 mt-2 overflow-hidden rounded-2xl">
      <div className="flex items-start gap-2 px-3.5 pt-3">
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold leading-tight text-white">Хүн байна уу?</p>
          <p className="mt-0.5 truncate text-[13px] text-slate-300">{prompt.name}</p>
        </div>
        <button type="button" onClick={onDismiss} aria-label="Хаах" className="-mr-1.5 -mt-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-400 active:bg-white/10">
          <X size={18} strokeWidth={2} aria-hidden />
        </button>
      </div>
      <div className="flex gap-2 px-3 pb-3 pt-2">
        <button type="button" onClick={() => onAnswer('yes')} className={`${btn} bg-hot text-ink`}>
          <Check size={17} strokeWidth={2.25} aria-hidden /> Байна
        </button>
        <button type="button" onClick={() => onAnswer('no')} className={`${btn} border border-line bg-ink/60 text-white`}>
          Байхгүй
        </button>
        {prompt.delayFlightNo && (
          <button type="button" onClick={() => onAnswer('delayed')} aria-label={`Нислэг саатсан (${prompt.delayFlightNo})`} className={`${btn} border border-taxi/60 bg-ink/60 text-taxi`}>
            <Plane size={16} strokeWidth={2} aria-hidden /> Нислэг саатсан
          </button>
        )}
      </div>
      <div className="h-1 bg-white/5" aria-hidden>
        <div key={prompt.key} className="crowd-timer h-full bg-white/30" style={{ animationDuration: `${PROMPT_TIMEOUT_MS}ms` }} />
      </div>
    </section>
  );
}
