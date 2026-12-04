import { useState, type FormEvent, type RefObject } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  QrCode,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { isValidIpInput } from '../network/ipDiscovery';
import type {
  ConnectionPhase,
  DiscoveredNetworkInfo,
  PeerContact,
} from '../types/p2p';

interface NodeSidebarProps {
  alias: string;
  onAliasChange: (val: string) => void;
  networkInfo: DiscoveredNetworkInfo | null;
  isDiscoveringIp: boolean;
  onRefreshIp: () => void;
  targetIpInput: string;
  onTargetIpChange: (val: string) => void;
  onConnectByIp: (ip: string, port: number | null) => void;
  onCreateQrInvite: () => void;
  onOpenQrScanner: () => void;
  onOpenReceiveToken: () => void;
  phase: ConnectionPhase;
  contacts: PeerContact[];
  onSelectContact: (contact: PeerContact) => void;
  onDeleteContact: (id: string) => void;
  ipInputRef: RefObject<HTMLInputElement | null>;
}

export function NodeSidebar({
  alias,
  onAliasChange,
  networkInfo,
  isDiscoveringIp,
  onRefreshIp,
  targetIpInput,
  onTargetIpChange,
  onConnectByIp,
  onCreateQrInvite,
  onOpenQrScanner,
  onOpenReceiveToken,
  phase,
  contacts,
  onSelectContact,
  onDeleteContact,
  ipInputRef,
}: NodeSidebarProps) {
  const [copiedIp, setCopiedIp] = useState(false);
  const [ipError, setIpError] = useState<string | null>(null);

  const parsedTarget = isValidIpInput(targetIpInput);
  const isBusy = phase === 'gathering' || phase === 'connecting';

  const handleCopyOwnIp = async () => {
    if (!networkInfo?.publicIp) return;
    const text = networkInfo.publicPort
      ? `${networkInfo.publicIp}:${networkInfo.publicPort}`
      : networkInfo.publicIp;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIp(true);
      window.setTimeout(() => setCopiedIp(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!parsedTarget.valid) {
      setIpError('Bitte eine gültige IPv4- oder IPv6-Adresse eingeben.');
      return;
    }
    setIpError(null);
    onConnectByIp(parsedTarget.ip, parsedTarget.port);
  };

  const handleTestSelfIp = () => {
    const ipToUse = networkInfo?.publicIp || '127.0.0.1';
    onTargetIpChange(ipToUse);
    setIpError(null);
  };

  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-white/8 bg-[#090D16] lg:w-[320px] lg:border-r lg:border-b-0">
      {/* Section 1: Own Public IP Identity */}
      <div className="border-b border-white/8 p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-200">
            Eigener P2P-Knoten
          </h2>
          <button
            type="button"
            onClick={onRefreshIp}
            disabled={isDiscoveringIp}
            title="Public IP über STUN neu ermitteln"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-slate-400 transition-colors hover:border-cyan-400/40 hover:text-cyan-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-40"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isDiscoveringIp ? 'animate-spin text-cyan-400' : ''}`}
            />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="local-alias-input"
              className="block text-xs font-medium text-slate-400"
            >
              Anzeigename
            </label>
            <input
              id="local-alias-input"
              type="text"
              maxLength={24}
              value={alias}
              onChange={(e) => onAliasChange(e.target.value)}
              placeholder="z. B. Knoten-Alpha"
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#0E1523] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none focus:ring-1 focus:ring-cyan-400/40"
            />
          </div>

          <div className="rounded-lg border border-white/10 bg-[#0D1320] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-400">Deine Public IP</span>
              {networkInfo?.publicIp && (
                <button
                  type="button"
                  onClick={handleCopyOwnIp}
                  className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 transition-colors hover:text-cyan-200 focus-visible:outline-none"
                >
                  {copiedIp ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      <span className="text-emerald-300">Kopiert</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Kopieren</span>
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="mt-1 font-mono text-base font-semibold tracking-tight text-white tabular-nums">
              {isDiscoveringIp ? (
                <span className="text-sm text-slate-400">Ermittle via STUN…</span>
              ) : networkInfo?.publicIp ? (
                <span>
                  {networkInfo.publicIp}
                  {networkInfo.publicPort ? (
                    <span className="text-cyan-300">:{networkInfo.publicPort}</span>
                  ) : null}
                </span>
              ) : (
                <span className="text-sm text-amber-300">
                  STUN nicht erreichbar
                </span>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
              <span>{networkInfo?.natHint ?? 'Initialisiere…'}</span>
              {networkInfo?.localIp && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    LAN {networkInfo.localIp}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: Direct Public IP Connection Form */}
      <div className="border-b border-white/8 p-5">
        <h2 className="text-sm font-semibold text-slate-200">
          Direktverbindung per IP
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-400">
          Gib die öffentliche IP-Adresse deines Gesprächspartners ein, um einen
          direkten WebRTC-Tunnel aufzubauen.
        </p>

        <form onSubmit={handleSubmit} className="mt-3.5 space-y-3">
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="target-public-ip"
                className="text-xs font-medium text-slate-300"
              >
                Ziel Public IP (:Port optional)
              </label>
              <button
                type="button"
                onClick={handleTestSelfIp}
                className="text-xs font-medium text-cyan-400 transition-colors hover:text-cyan-300"
              >
                Tab-Test IP
              </button>
            </div>
            <input
              ref={ipInputRef}
              id="target-public-ip"
              type="text"
              value={targetIpInput}
              onChange={(e) => {
                onTargetIpChange(e.target.value);
                if (ipError) setIpError(null);
              }}
              placeholder="z. B. 84.112.194.22"
              className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0E1523] px-3 py-2.5 font-mono text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/50 tabular-nums"
            />
            {ipError && (
              <p className="mt-1.5 text-xs text-rose-400">{ipError}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isBusy}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-[#05080E] transition-all duration-150 hover:bg-cyan-300 neon-glow-cyan focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 disabled:opacity-50 whitespace-nowrap"
          >
            <span>{isBusy ? 'Verbinde…' : 'Direkt verbinden'}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={onCreateQrInvite}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-400/10 px-3 py-2 text-xs font-medium text-cyan-200 transition-colors hover:bg-cyan-400/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-40 whitespace-nowrap"
          >
            <QrCode className="h-3.5 w-3.5" />
            <span>QR-Einladung</span>
          </button>

          <button
            type="button"
            onClick={onOpenQrScanner}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-[#0E1523] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400/40 hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 whitespace-nowrap"
          >
            <ScanLine className="h-3.5 w-3.5" />
            <span>QR scannen</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenReceiveToken}
          className="mt-2 w-full rounded-lg border border-white/10 bg-transparent px-4 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-cyan-400/40 hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 whitespace-nowrap"
        >
          Einladungs-Code einfügen
        </button>
      </div>

      {/* Section 3: Local Saved Peers */}
      <div className="flex-1 overflow-y-auto p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-200">
            Bekannte Peers
          </h2>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {contacts.length}
          </span>
        </div>

        {contacts.length === 0 ? (
          <div className="mt-3 rounded-lg border border-dashed border-white/10 p-4 text-center">
            <UserPlus className="mx-auto h-4 w-4 text-slate-500" />
            <p className="mt-2 text-xs text-slate-400">
              Verbundene Peers können lokal im Browser gespeichert werden — ohne
              Cloud-Konto.
            </p>
          </div>
        ) : (
          <ul className="mt-3 space-y-2">
            {contacts.map((c) => (
              <li
                key={c.id}
                className="group flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-[#0D1320] px-3 py-2.5 transition-colors hover:border-cyan-400/30"
              >
                <button
                  type="button"
                  onClick={() => onSelectContact(c)}
                  className="min-w-0 flex-1 text-left focus-visible:outline-none"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-medium text-slate-100">
                      {c.alias}
                    </span>
                    {c.verified && (
                      <ShieldCheck
                        className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                        aria-label="Verifizierter Fingerprint"
                      />
                    )}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-xs text-slate-400 tabular-nums">
                    {c.publicIp}
                    {c.port ? `:${c.port}` : ''}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteContact(c.id)}
                  aria-label={`${c.alias} entfernen`}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-rose-500/10 hover:text-rose-400 focus-visible:outline-none"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
