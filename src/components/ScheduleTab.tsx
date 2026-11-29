import { useState } from 'react';
import type { UBEvent } from '../types';
import { ArrivalsTab } from './ArrivalsTab';
import { PageHeader } from './Brand';
import { EventsTab } from './EventsTab';
import { Segmented } from './ui';
import { UsageStatsToggle } from './UsageStatsToggle';

type View = 'events' | 'arrivals';

export function ScheduleTab({ onShowOnMap }: { onShowOnMap: (e: UBEvent) => void }) {
  const [view, setView] = useState<View>('events');
  const [eventsLive, setEventsLive] = useState(false);
  const live = view === 'events' && eventsLive;
  return (
    <div className="min-h-full">
      <PageHeader
        demo={view === 'events' && !eventsLive}
        live={live}
        liveLabel="Шууд (Ticket.mn)"
        title="Хуваарь"
        subtitle={view === 'events' ? 'Үзэгчид гарах мөчид дуудлага огцом өснө' : 'Өндөр үнийн, холын дуудлагын хуваарь'}
      />
      <div className="px-4 pt-4">
        <Segmented<View>
          label="Хуваарийн төрөл"
          value={view}
          onChange={setView}
          options={[
            { key: 'events', label: 'Эвент' },
            { key: 'arrivals', label: 'Нислэг & Галт тэрэг' },
          ]}
        />
      </div>
      {view === 'events' ? <EventsTab onShowOnMap={onShowOnMap} onLiveChange={setEventsLive} /> : <ArrivalsTab />}
      <div className="px-4 pb-6">
        <UsageStatsToggle />
      </div>
    </div>
  );
}
