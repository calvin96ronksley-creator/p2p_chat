import type { ConnectionPhase } from '../types/p2p';

export type ActiveTab = 'chat' | 'network' | 'keys' | 'protocol';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  phase: ConnectionPhase;
  onPrimaryAction: () => void;
}

const NAV_ITEMS: { id: ActiveTab; label: string }[] = [
  { id: 'chat', label: 'Direkt-Chat' },
  { id: 'network', label: 'Public-IP' },
  { id: 'keys', label: 'Schlüssel' },
  { id: 'protocol', label: 'Protokoll' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  phase,
  onPrimaryAction,
}: TopBarProps) {
  const isConnectedOrPending =
    phase === 'connected' ||
    phase === 'connecting' ||
    phase === 'awaiting_answer' ||
    phase === 'gathering';

  return (
    <header className="sticky top-0 z-30 flex h-14 w-full items-center justify-between gap-8 border-b border-white/8 bg-[#06090F]/90 px-4 backdrop-blur-md sm:px-6">
      {/* Zone 1: Single-element brand wordmark */}
      <button
        type="button"
        onClick={() => onSelectTab('chat')}
        className="font-display text-lg font-bold tracking-tight text-white transition-colors hover:text-cyan-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 whitespace-nowrap shrink-0"
      >
        AEGIS
      </button>

      {/* Zone 2: Clean single-line navigation links */}
      <nav
        aria-label="Hauptnavigation"
        className="flex items-center gap-4 overflow-x-auto sm:gap-7"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative py-1.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                isActive
                  ? 'text-cyan-300'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-[11px] h-[2px] bg-cyan-400 shadow-[0_0_10px_#00F0FF]"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary action button */}
      <div className="flex items-center shrink-0">
        {isConnectedOrPending ? (
          <button
            type="button"
            onClick={onPrimaryAction}
            className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-300 transition-colors duration-150 hover:bg-rose-500/20 hover:text-rose-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 whitespace-nowrap shrink-0"
          >
            Trennen
          </button>
        ) : (
          <button
            type="button"
            onClick={onPrimaryAction}
            className="rounded-lg bg-cyan-400 px-4 py-2 text-xs font-semibold text-[#05080E] transition-all duration-150 hover:bg-cyan-300 neon-glow-cyan focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 whitespace-nowrap shrink-0"
          >
            Verbinden
          </button>
        )}
      </div>
    </header>
  );
}
