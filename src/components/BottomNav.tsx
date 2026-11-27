import { CalendarClock, Plane, Radar, Wallet } from 'lucide-react';
import type { TabKey } from '../types';

const TABS: { key: TabKey; label: string; Icon: typeof Radar }[] = [
  { key: 'map', label: 'Радар', Icon: Radar },
  { key: 'events', label: 'Эвент', Icon: CalendarClock },
  { key: 'arrivals', label: 'Нислэг & Галт тэрэг', Icon: Plane },
  { key: 'shift', label: 'Ээлж', Icon: Wallet },
];

export function BottomNav({ tab, onChange }: { tab: TabKey; onChange: (t: TabKey) => void }) {
  return (
    <nav className="pb-safe shrink-0 border-t border-line/60 bg-ink" aria-label="Үндсэн цэс">
      <div className="grid grid-cols-4">
        {TABS.map(({ key, label, Icon }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onChange(key)}
              aria-current={active ? 'page' : undefined}
              className={`flex h-16 flex-col items-center justify-center gap-1 px-1 text-center text-[11px] font-semibold leading-tight ${
                active ? 'text-taxi' : 'text-slate-400 active:text-slate-200'
              }`}
            >
              <Icon size={24} strokeWidth={active ? 2.5 : 2} aria-hidden />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
