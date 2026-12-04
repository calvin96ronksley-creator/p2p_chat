import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { ProtocolEvent } from '../types/p2p';

interface ProtocolLogViewProps {
  events: ProtocolEvent[];
  onClear: () => void;
}

type LayerFilter = 'ALL' | ProtocolEvent['layer'];

const FILTERS: { id: LayerFilter; label: string }[] = [
  { id: 'ALL', label: 'Alle' },
  { id: 'ICE', label: 'ICE' },
  { id: 'WEBRTC', label: 'WebRTC' },
  { id: 'ECDH', label: 'ECDH' },
  { id: 'AES-GCM', label: 'AES-GCM' },
  { id: 'CHANNEL', label: 'Kanal' },
];

export function ProtocolLogView({ events, onClear }: ProtocolLogViewProps) {
  const [filter, setFilter] = useState<LayerFilter>('ALL');

  const visibleEvents =
    filter === 'ALL' ? events : events.filter((e) => e.layer === filter);

  return (
    <section className="flex-1 overflow-y-auto bg-cyber-grid px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Echtzeit-Protokollinspektor
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Chronologische Aufzeichnung aller lokalen ICE-, WebRTC- und
              WebCrypto-Vorgänge.
            </p>
          </div>
          <button
            type="button"
            onClick={onClear}
            disabled={events.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3.5 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-rose-400/40 hover:text-rose-300 disabled:opacity-40 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Einträge leeren</span>
          </button>
        </div>

        {/* Interactive Filter Segmented Control */}
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-[#0B101B] p-1">
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-cyan-400/15 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0B101B]">
          {visibleEvents.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              Keine Protokollereignisse in dieser Ansicht vorhanden.
            </div>
          ) : (
            <div className="divide-y divide-white/6">
              {visibleEvents.map((evt) => (
                <div
                  key={evt.id}
                  className="flex flex-wrap items-baseline justify-between gap-3 px-5 py-3 text-xs"
                >
                  <div className="flex flex-wrap items-baseline gap-3">
                    <span className="font-mono text-slate-500 tabular-nums">
                      {new Date(evt.timestamp).toLocaleTimeString('de-DE', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                    <span
                      className={`font-mono font-semibold ${
                        evt.layer === 'AES-GCM' || evt.layer === 'ECDH'
                          ? 'text-emerald-300'
                          : evt.layer === 'CHANNEL'
                            ? 'text-cyan-300'
                            : 'text-slate-300'
                      }`}
                    >
                      {evt.layer}
                    </span>
                    <span className="text-slate-200">{evt.message}</span>
                  </div>
                  {evt.detail && (
                    <span className="font-mono text-slate-400 tabular-nums">
                      {evt.detail}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
