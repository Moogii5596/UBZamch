export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className={`font-extrabold tracking-tight ${compact ? 'text-xl' : 'text-2xl'}`}>
        <span className="text-taxi">UB</span>
        <span className="text-white">Zamch</span>
      </span>
      <span className="text-xs font-medium text-slate-400">Дуудлага руу хөтөлнө</span>
    </div>
  );
}

export function PageHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <header className="pt-safe sticky top-0 z-10 border-b border-line/60 bg-ink/95 backdrop-blur">
      <div className="px-4 pb-3 pt-3">
        <Brand compact />
        <h1 className="mt-2 text-xl font-bold text-white">{title}</h1>
        <p className="text-sm text-slate-400">{subtitle}</p>
      </div>
    </header>
  );
}
