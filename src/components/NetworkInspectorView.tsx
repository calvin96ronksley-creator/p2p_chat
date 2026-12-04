import { RefreshCw } from 'lucide-react';
import type { DiscoveredNetworkInfo } from '../types/p2p';

interface NetworkInspectorViewProps {
  networkInfo: DiscoveredNetworkInfo | null;
  isDiscovering: boolean;
  onRefresh: () => void;
}

export function NetworkInspectorView({
  networkInfo,
  isDiscovering,
  onRefresh,
}: NetworkInspectorViewProps) {
  return (
    <section className="flex-1 overflow-y-auto bg-cyber-grid px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Public-IP & ICE-Netzwerkanalyse
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Reine Client-seitige STUN-Abfrage über WebRTC ohne zentralen
              App-Server.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isDiscovering}
            className="inline-flex items-center gap-2 rounded-lg border border-cyan-400/40 bg-cyan-400/10 px-4 py-2 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-400/20 disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isDiscovering ? 'animate-spin' : ''}`}
            />
            <span>ICE-Kandidaten neu scannen</span>
          </button>
        </div>

        {/* Summary Grid */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-[#0B101B] p-4">
            <div className="text-xs text-slate-400">Öffentliche IPv4</div>
            <div className="mt-1.5 font-mono text-lg font-semibold text-cyan-300 tabular-nums">
              {networkInfo?.publicIp ?? 'Nicht erkannt'}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#0B101B] p-4">
            <div className="text-xs text-slate-400">Reflexiver UDP-Port</div>
            <div className="mt-1.5 font-mono text-lg font-semibold text-white tabular-nums">
              {networkInfo?.publicPort ?? '—'}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#0B101B] p-4">
            <div className="text-xs text-slate-400">Lokale Host-IP</div>
            <div className="mt-1.5 font-mono text-lg font-semibold text-slate-200 tabular-nums">
              {networkInfo?.localIp ?? 'mDNS geschützt'}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#0B101B] p-4">
            <div className="text-xs text-slate-400">NAT-Diagnose</div>
            <div className="mt-1.5 text-sm font-medium text-emerald-300">
              {networkInfo?.natHint ?? 'Ausstehend'}
            </div>
          </div>
        </div>

        {/* Candidates Table */}
        <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0B101B]">
          <div className="border-b border-white/8 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-white">
              Gefundene ICE-Kandidaten
            </h2>
          </div>

          {!networkInfo || networkInfo.candidates.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              {isDiscovering
                ? 'Sammle ICE-Kandidaten über öffentliche STUN-Server…'
                : 'Keine ICE-Kandidaten verfügbar. Prüfe ggf. Firewall- oder VPN-Einstellungen.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-white/8 text-xs text-slate-400">
                    <th className="px-5 py-3 font-medium">Typ</th>
                    <th className="px-5 py-3 font-medium">Protokoll</th>
                    <th className="px-5 py-3 font-medium">Adresse</th>
                    <th className="px-5 py-3 font-medium text-right">Port</th>
                    <th className="px-5 py-3 font-medium text-right">Familie</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {networkInfo.candidates.map((cand) => (
                    <tr
                      key={cand.id}
                      className="transition-colors hover:bg-white/[0.02]"
                    >
                      <td className="px-5 py-2.5 font-mono text-xs text-cyan-300">
                        {cand.type.toUpperCase()}
                      </td>
                      <td className="px-5 py-2.5 font-mono text-xs text-slate-300">
                        {cand.protocol.toUpperCase()}
                      </td>
                      <td className="px-5 py-2.5 font-mono text-xs text-white tabular-nums">
                        {cand.address}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono text-xs text-slate-200 tabular-nums">
                        {cand.port}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono text-xs text-slate-400">
                        {cand.family}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
