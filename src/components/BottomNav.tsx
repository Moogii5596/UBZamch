import { CalendarClock, CarTaxiFront, MessagesSquare, Radar, Wallet } from 'lucide-react';
import type { TabKey } from '../types';

const TABS: { key: TabKey; label: string; Icon: typeof Radar }[] = [
  { key: 'map', label: 'Радар', Icon: Radar },
  { key: 'pickup', label: 'Хүргэлт', Icon: CarTaxiFront },
  { key: 'chat', label: 'Чат', Icon: MessagesSquare },
  { key: 'schedule', label: 'Хуваарь', Icon: CalendarClock },
  { key: 'shift', label: 'Ээлж', Icon: Wallet },
];

interface Props {
  tab: TabKey;
  onChange: (t: TabKey) => void;
  /** Идэвхтэй дуудлагатай үед «Хүргэлт» таб дээр цэг асна. */
  pickupDot?: boolean;
}

export function BottomNav({ tab, onChange, pickupDot = false }: Props) {
  return (
    <nav className="pb-safe shrink-0 border-t border-line/60 bg-ink/95 backdrop-blur" aria-label="Үндсэн цэс">
      <div className="grid grid-cols-5">
        {TABS.map(({ key, label, Icon }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onChange(key)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex h-16 flex-col items-center justify-center gap-0.5 px-1 text-center text-[11px] font-semibold leading-tight ${
                active ? 'font-bold text-taxi' : 'text-slate-400 active:text-slate-200'
              }`}
            >
              <span
                className={`relative grid h-8 w-14 place-items-center rounded-full transition-colors ${active ? 'bg-taxi/15' : ''}`}
              >
                <Icon size={24} strokeWidth={active ? 2.5 : 2} aria-hidden />
                {key === 'pickup' && pickupDot && (
                  <span className="absolute right-2.5 top-0 h-2.5 w-2.5 rounded-full bg-hot ring-2 ring-ink" aria-label="Идэвхтэй дуудлага" />
                )}
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
