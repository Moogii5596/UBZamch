import { CalendarClock, CarTaxiFront, MessagesSquare, Radar, Wallet } from 'lucide-react';
import type { TabKey } from '../types';
import { isTabHidden } from '../lib/features';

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

const VISIBLE_TABS = TABS.filter((t) => !isTabHidden(t.key));

export function BottomNav({ tab, onChange, pickupDot = false }: Props) {
  return (
    <nav className="pb-safe shrink-0 border-t border-white/[0.08] bg-ink" aria-label="Үндсэн цэс">
      <div className="grid" style={{ gridTemplateColumns: `repeat(${VISIBLE_TABS.length}, minmax(0, 1fr))` }}>
        {VISIBLE_TABS.map(({ key, label, Icon }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onChange(key)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex h-14 flex-col items-center justify-center gap-1 px-1 text-center text-[11px] leading-none ${
                active ? 'font-semibold text-paper' : 'font-medium text-slate-500 active:text-slate-300'
              }`}
            >
              {/* Идэвхтэй таб: дээд ирмэг дээрх нарийн зураас — хайрцаглсан дэвсгэргүй. */}
              {active && <span className="absolute top-0 h-0.5 w-6 rounded-full bg-taxi" aria-hidden />}
              <span className="relative">
                <Icon size={20} strokeWidth={1.75} aria-hidden />
                {key === 'pickup' && pickupDot && (
                  <span className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-hot ring-2 ring-ink" aria-label="Идэвхтэй дуудлага" />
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
