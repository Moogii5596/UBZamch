import { Check, Navigation } from './Icons';
import { DriversHeading } from './DriversHeading';
import { VENUE_CATEGORY_LABEL } from '../../shared/venues';
import { radarStatusText, ubClock, ubDayLabel, type VenuePin } from '../../shared/venueRadar';
import { distanceText } from '../lib/util';
import { MetricRow, SheetClose, SheetGrabber, TONE_DOT, TONE_TEXT, sheetChip, sheetCls, sheetCta, sheetSecondary } from './ui';

interface Props {
  venue: VenuePin;
  now: number;
  gps: [number, number] | null;
  /** Энэ төхөөрөмж сүүлийн 30 минутад баталсан эсэх. */
  voted: boolean;
  /** Тийшээ явж буй жолоочийн тоо (Үе шат 3); эрэлтийн цэг биш бол null — мөр харагдахгүй. */
  heading?: number | null;
  /** Сүүлийн татах алдсан — тоо хуучин байж болно. */
  headingStale?: boolean;
  /** «3 жолооч баталсан» / «Хүн байхгүй гэж 2 жолооч мэдээлсэн» (Үе шат 4, сүүлийн 30 мин). */
  confirmation?: string | null;
  onConfirm: () => void;
  onClose: () => void;
  /** «Чиглэх»: Google Maps нээнэ (App бүртгэлтэй нь хамт дамжуулна). */
  onNavigate: () => void;
}

/** Газрын цэгийн карт — зөвхөн таксины эрэлтэд хамаатай зүйлс: хэзээ тарах, хэдэн хүн, яаж очих. */
export function VenueSheet({ venue, now, gps, voted, heading = null, headingStale = false, confirmation = null, onConfirm, onClose, onNavigate }: Props) {
  const schedule = venue.events.slice(0, 6);
  const more = venue.events.length - schedule.length;
  // Сүүлийн 30 минутын нийт жолооч нарын баталгаажуулалт (Supabase-ийн хамтын тоолуур).
  const count = venue.confirmCount ?? 0;
  const status = venue.state === 'peak' ? 'ОДОО' : venue.state === 'surge' ? `${venue.minutesToEnd} мин` : 'Тайван';

  return (
    <section role="dialog" aria-label={venue.name} className={sheetCls}>
      <SheetGrabber />
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold leading-snug text-white">{venue.name}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 tabular-nums">
            <span className={sheetChip}>{VENUE_CATEGORY_LABEL[venue.category]}</span>
            <span className={sheetChip}>Бүртгэлтэй: {venue.registeredCount}</span>
            {venue.todayCount > 0 && <span className={sheetChip}>Өнөөдөр: {venue.todayCount}</span>}
          </div>
        </div>
        <SheetClose onClose={onClose} />
      </div>

      <MetricRow
        items={[
          { label: 'Төлөв', value: status, tone: venue.state },
          { label: 'Зай', value: distanceText(gps, venue.lat, venue.lng) },
          { label: 'Хүмүүс', value: venue.crowd ? `~${venue.crowd.toLocaleString('en-US')}` : '—' },
        ]}
      />
      {heading !== null && <DriversHeading n={heading} stale={headingStale} confirmation={confirmation} />}

      <p role="status" className={`mt-4 flex items-start gap-2.5 text-[15px] font-semibold leading-snug tabular-nums ${TONE_TEXT[venue.state]}`}>
        <span className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${TONE_DOT[venue.state]}`} aria-hidden />
        {radarStatusText(venue, now)}
      </p>

      {schedule.length > 0 && (
        <div className="mt-4">
          <h3 className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Тарах цагийн хуваарь</h3>
          <ul className="mt-1 divide-y divide-white/[0.06]">
            {schedule.map((e) => (
              <li key={e.id} className="flex items-baseline gap-3 py-2">
                <span className="shrink-0 text-[15px] font-semibold tabular-nums text-white">
                  {ubDayLabel(e.endsAt, now)} · {ubClock(e.endsAt)}
                </span>
                <span className="min-w-0 truncate text-[13px] text-slate-400">{e.title}</span>
              </li>
            ))}
          </ul>
          {more > 0 && <p className="mt-1 text-xs tabular-nums text-slate-400">+ өөр {more} хуваарь</p>}
        </div>
      )}

      <div className="mt-5 grid grid-cols-[auto_1fr] gap-2.5">
        <button type="button" onClick={onConfirm} disabled={voted} className={sheetSecondary}>
          <Check size={18} strokeWidth={2} aria-hidden />
          {voted ? 'Баталсан' : 'Үнэн байна'}
          {count > 0 ? ` (${count})` : ''}
        </button>
        <button type="button" onClick={onNavigate} aria-label="Google Maps-аар чиглэх" className={sheetCta}>
          <Navigation size={18} strokeWidth={2} aria-hidden />
          Чиглэх
        </button>
      </div>
    </section>
  );
}
