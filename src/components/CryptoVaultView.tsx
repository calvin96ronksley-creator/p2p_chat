import { CheckCircle2, KeyRound, RefreshCw, ShieldCheck } from 'lucide-react';
import type { ActivePeerStats, ConnectionPhase } from '../types/p2p';

interface CryptoVaultViewProps {
  phase: ConnectionPhase;
  stats: ActivePeerStats | null;
  nodeId: string;
  onVerifyFingerprint: () => void;
  onRotateKeys: () => Promise<void>;
}

export function CryptoVaultView({
  phase,
  stats,
  nodeId,
  onVerifyFingerprint,
  onRotateKeys,
}: CryptoVaultViewProps) {
  const isConnected = phase === 'connected' && stats !== null;

  return (
    <section className="flex-1 overflow-y-auto bg-cyber-grid px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Kryptografie & Schlüsselprüfung
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Doppelte Ende-zu-Ende-Verschlüsselung über WebRTC DTLS und
              WebCrypto ECDH P-256 + AES-256-GCM.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onRotateKeys()}
            disabled={isConnected}
            title={
              isConnected
                ? 'Während aktiver Sitzung gesperrt'
                : 'Lokales ECDH-Schlüsselpaar erneuern'
            }
            className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#0B101B] px-4 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-cyan-400/40 hover:text-cyan-200 disabled:opacity-40 whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Schlüssel rotieren</span>
          </button>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {/* Local Cryptographic Suite */}
          <div className="rounded-xl border border-white/10 bg-[#0B101B] p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <KeyRound className="h-4 w-4 text-cyan-300" />
              <h2 className="text-base font-semibold text-white">
                Lokale Cipher-Suite
              </h2>
            </div>

            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between border-b border-white/6 pb-2.5">
                <dt className="text-slate-400">Schlüsselaustausch</dt>
                <dd className="font-mono text-xs text-cyan-300">
                  ECDH NIST P-256
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-white/6 pb-2.5">
                <dt className="text-slate-400">Nutzdaten-Chiffre</dt>
                <dd className="font-mono text-xs text-emerald-300">
                  AES-256-GCM (96-bit IV)
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-white/6 pb-2.5">
                <dt className="text-slate-400">Transportschutz</dt>
                <dd className="font-mono text-xs text-slate-200">
                  WebRTC DTLS + SCTP
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">Temporäre Knoten-ID</dt>
                <dd className="font-mono text-xs text-slate-300 tabular-nums">
                  {nodeId}
                </dd>
              </div>
            </dl>
          </div>

          {/* Safety Fingerprint (SAS) */}
          <div className="rounded-xl border border-white/10 bg-[#0B101B] p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <ShieldCheck
                className={`h-4 w-4 ${
                  isConnected && stats.fingerprintVerified
                    ? 'text-emerald-400'
                    : 'text-cyan-300'
                }`}
              />
              <h2 className="text-base font-semibold text-white">
                Sicherheits-Fingerprint (SAS)
              </h2>
            </div>

            {!isConnected ? (
              <p className="text-sm leading-relaxed text-slate-400">
                Sobald eine direkte Verbindung zu einem Peer steht, erscheint
                hier der gemeinsame SHA-256 Fingerprint beider ECDH-Schlüssel
                zum Abgleich gegen Man-in-the-Middle-Angriffe.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="rounded-lg border border-cyan-400/25 bg-[#06090F] p-4 text-center font-mono text-lg font-semibold tracking-wider text-cyan-200 tabular-nums">
                  {stats.safetyFingerprint}
                </div>
                <p className="text-xs leading-relaxed text-slate-400">
                  Vergleiche diese 4 Hex-Blöcke mit deinem Gesprächspartner.
                  Stimmen sie überein, existiert kein zwischengeschalteter
                  Angreifer.
                </p>

                {stats.fingerprintVerified ? (
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Fingerprint für diese Sitzung bestätigt</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onVerifyFingerprint}
                    className="w-full rounded-lg border border-emerald-400/40 bg-emerald-400/15 px-4 py-2.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-400/25"
                  >
                    Übereinstimmung bestätigen
                  </button>
                )}

                <div className="border-t border-white/8 pt-3 text-xs text-slate-400">
                  <span>Gesendet: {stats.bytesSent} B</span>
                  <span className="mx-2 text-slate-600">·</span>
                  <span>Empfangen: {stats.bytesReceived} B</span>
                  <span className="mx-2 text-slate-600">·</span>
                  <span>Pakete: {stats.messagesEncrypted}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
