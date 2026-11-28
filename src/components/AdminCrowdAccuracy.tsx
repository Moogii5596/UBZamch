import { useCallback, useEffect, useState } from 'react';
import { accuracyVerdict, hitRate, type AccuracyRow } from '../../shared/crowdReports';
import { adminCrowdAccuracy } from '../services/crowdReports';
import { Notice, Segmented, cardCls } from './ui';

const KIND_LABEL: Record<AccuracyRow['target_kind'], string> = { venue: 'Газар', hub: 'Буудал', zone: 'Бүс', signal: 'Дохио' };
const DAYS = [
  { key: '1', label: 'Өнөөдөр' },
  { key: '7', label: '7 хоног' },
  { key: '30', label: '30 хоног' },
] as const;
type DaysKey = (typeof DAYS)[number]['key'];

const VERDICT: Record<ReturnType<typeof accuracyVerdict>, { text: string; cls: string }> = {
  ok: { text: 'Таамаг тохирч байна', cls: 'text-hot' },
  overestimated: { text: 'Таамаг өндөр — бууруулах', cls: 'text-alert' },
  few: { text: 'Хариулт цөөн', cls: 'text-slate-400' },
};

/**
 * «Таамаг ↔ баталгаа» (Үе шат 4): цэг тус бүрийн тооцоолсон хүний тоо ба төлвийг жолооч нарын «Хүн байна уу?»
 * хариулттай харьцуулна. Зөвхөн нийлбэр — төхөөрөмжийн дугаар харагдахгүй.
 */
export function AdminCrowdAccuracy({ pin }: { pin: string }) {
  const [days, setDays] = useState<DaysKey>('7');
  const [rows, setRows] = useState<AccuracyRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await adminCrowdAccuracy(pin, Number(days)));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Алдаа гарлаа');
    }
  }, [pin, days]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="space-y-3" aria-label="Таамаг ба баталгаа">
      <h3 className="text-base font-bold text-white">Таамаг ↔ жолоочийн баталгаа</h3>
      <p className="text-xs leading-relaxed text-slate-400">
        «Хүн байна уу?» асуултын хариулт цэг тус бүрээр. «Таамаг зөв» = Байна ÷ (Байна + Байхгүй). 50%-иас бага бол тухайн цэгийн
        хүний тооны таамгийг бууруулна: нислэг — <code>shared/crowdEstimates.ts</code>, газар — <code>shared/venues.ts</code>, бүс —{' '}
        <code>shared/demandZones.ts</code>.
      </p>
      <Segmented<DaysKey> label="Хугацаа" value={days} onChange={setDays} options={DAYS.map((d) => ({ key: d.key, label: d.label }))} />
      {error && <Notice tone="warn">{error}</Notice>}
      {rows !== null && rows.length === 0 && <p className={`${cardCls} text-sm text-slate-300`}>Энэ хугацаанд хариулт алга.</p>}
      <ul className="space-y-2">
        {(rows ?? []).map((r) => {
          const rate = hitRate(r);
          const v = VERDICT[accuracyVerdict(r)];
          return (
            <li key={r.target_id} className={cardCls}>
              <div className="flex items-baseline justify-between gap-2">
                <p className="min-w-0 truncate font-bold text-white">{r.target_name}</p>
                <span className="shrink-0 text-xs text-slate-400">{KIND_LABEL[r.target_kind]}</span>
              </div>
              <p className="mt-1 text-sm tabular-nums text-slate-300">
                Таамаг: {r.avg_predicted_crowd !== null ? `~${r.avg_predicted_crowd.toLocaleString('en-US')} хүн` : '—'}
                {r.peak_yes + r.peak_no > 0 && ` · «Оргил» үед: ${r.peak_yes} байна / ${r.peak_no} байхгүй`}
              </p>
              <p className="mt-1 text-sm font-semibold tabular-nums text-slate-200">
                Байна {r.yes} · Байхгүй {r.no}
                {r.delayed > 0 && ` · Нислэг саатсан ${r.delayed}`} · {r.drivers} жолооч
              </p>
              <p className={`mt-1 text-sm font-bold tabular-nums ${v.cls}`}>
                {rate !== null ? `Таамаг зөв ${rate}% · ` : ''}
                {v.text}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
