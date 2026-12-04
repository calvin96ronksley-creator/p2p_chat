import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  BookmarkPlus,
  Check,
  Copy,
  Download,
  FileText,
  Flame,
  Link2,
  Lock,
  Paperclip,
  QrCode,
  ScanLine,
  Send,
  ShieldCheck,
  Smartphone,
  Terminal,
} from 'lucide-react';
import { buildShareableQrUrl } from '../crypto/e2ee';
import type {
  ActivePeerStats,
  ChatMessage,
  ConnectionPhase,
  DiscoveredNetworkInfo,
} from '../types/p2p';
import { P2PTopologySvg } from './P2PTopologySvg';
import { QrCodeView } from './QrCodeView';

interface ChatWorkspaceProps {
  phase: ConnectionPhase;
  errorMessage: string | null;
  networkInfo: DiscoveredNetworkInfo | null;
  targetIpInput: string;
  generatedToken: string;
  generatedTokenKind: 'offer' | 'answer' | null;
  receiveModalTrigger: number;
  onAcceptOfferToken: (token: string) => Promise<void>;
  onAcceptAnswerToken: (token: string) => Promise<void>;
  onCreateQrInvite: () => void;
  onOpenQrScanner: () => void;
  qrInviteStatusNote: string | null;
  messages: ChatMessage[];
  onSendMessage: (text: string, burnSeconds?: number) => Promise<void>;
  onSendFile: (file: File, burnSeconds?: number) => Promise<void>;
  onTypingChange: (isTyping: boolean) => void;
  remoteTyping: boolean;
  stats: ActivePeerStats | null;
  onSavePeer: () => void;
  peerSaved: boolean;
  onBurnAll: () => Promise<void>;
  onOpenKeysTab: () => void;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ChatWorkspace({
  phase,
  errorMessage,
  networkInfo,
  targetIpInput,
  generatedToken,
  generatedTokenKind,
  receiveModalTrigger,
  onAcceptOfferToken,
  onAcceptAnswerToken,
  onCreateQrInvite,
  onOpenQrScanner,
  qrInviteStatusNote,
  messages,
  onSendMessage,
  onSendFile,
  onTypingChange,
  remoteTyping,
  stats,
  onSavePeer,
  peerSaved,
  onBurnAll,
  onOpenKeysTab,
}: ChatWorkspaceProps) {
  const [pasteToken, setPasteToken] = useState('');
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [isApplyingToken, setIsApplyingToken] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [draft, setDraft] = useState('');
  const [burnSeconds, setBurnSeconds] = useState<number>(0);
  const [sendError, setSendError] = useState<string | null>(null);
  const [expandedCipherIds, setExpandedCipherIds] = useState<Set<string>>(new Set());
  const [nowTick, setNowTick] = useState(() => Date.now());

  const pasteRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    if (receiveModalTrigger > 0 && phase !== 'connected') {
      pasteRef.current?.focus();
    }
  }, [receiveModalTrigger, phase]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, remoteTyping]);

  // Live 1s ticker for Burn-After-Read countdowns
  useEffect(() => {
    const hasExpiring = messages.some((m) => typeof m.expiresAt === 'number');
    if (!hasExpiring) return;
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [messages]);

  const handleCopyToken = async () => {
    if (!generatedToken) return;
    try {
      await navigator.clipboard.writeText(generatedToken);
      setCopiedToken(true);
      window.setTimeout(() => setCopiedToken(false), 1800);
    } catch {
      // ignore
    }
  };

  const shareableQrUrl =
    generatedToken && generatedTokenKind
      ? buildShareableQrUrl(generatedToken, generatedTokenKind)
      : '';

  const handleCopyShareUrl = async () => {
    if (!shareableQrUrl) return;
    try {
      await navigator.clipboard.writeText(shareableQrUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleApplyToken = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = pasteToken.trim();
    if (!cleaned) {
      setTokenError('Bitte einen gültigen AEGIS1-Code einfügen.');
      return;
    }
    setTokenError(null);
    setIsApplyingToken(true);
    try {
      if (phase === 'awaiting_answer' && generatedTokenKind === 'offer') {
        await onAcceptAnswerToken(cleaned);
      } else {
        await onAcceptOfferToken(cleaned);
      }
      setPasteToken('');
    } catch (err) {
      setTokenError(
        err instanceof Error ? err.message : 'Code konnte nicht verarbeitet werden.'
      );
    } finally {
      setIsApplyingToken(false);
    }
  };

  const handleSendSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setSendError(null);
    setDraft('');
    onTypingChange(false);
    try {
      await onSendMessage(text, burnSeconds > 0 ? burnSeconds : undefined);
    } catch (err) {
      setSendError(
        err instanceof Error ? err.message : 'Senden fehlgeschlagen.'
      );
      setDraft(text);
    }
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    onTypingChange(val.length > 0);
    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current);
    }
    typingTimeoutRef.current = window.setTimeout(() => {
      onTypingChange(false);
    }, 1500);
  };

  const handleFilePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSendError(null);
    try {
      await onSendFile(file, burnSeconds > 0 ? burnSeconds : undefined);
    } catch (err) {
      setSendError(
        err instanceof Error ? err.message : 'Dateiversand fehlgeschlagen.'
      );
    }
  };

  const toggleCipherInspect = (id: string) => {
    setExpandedCipherIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // --- CONNECTED CHAT WORKSPACE ---
  if (phase === 'connected' && stats) {
    return (
      <section className="flex min-h-0 flex-1 flex-col bg-[#06090F]">
        {/* Live Encrypted Connection Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 bg-[#0A0F1A] px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#00FF9D]"
            />
            <span className="font-semibold text-emerald-300">
              Direkt verbunden
            </span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-slate-200 tabular-nums">
              {stats.remoteAlias} ({stats.remoteIp}
              {stats.remotePort ? `:${stats.remotePort}` : ''})
            </span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-cyan-300 tabular-nums">
              RTT {stats.rttMs !== null ? `${stats.rttMs} ms` : 'misst…'}
            </span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={onOpenKeysTab}
              className="inline-flex items-center gap-1 font-mono text-slate-300 transition-colors hover:text-cyan-300"
              title="Sicherheits-Fingerprint prüfen"
            >
              <ShieldCheck
                className={`h-3.5 w-3.5 ${
                  stats.fingerprintVerified ? 'text-emerald-400' : 'text-cyan-400'
                }`}
              />
              <span>{stats.safetyFingerprint}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSavePeer}
              disabled={peerSaved}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-cyan-400/40 hover:text-cyan-200 disabled:border-emerald-400/30 disabled:text-emerald-300 whitespace-nowrap"
            >
              {peerSaved ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Gespeichert</span>
                </>
              ) : (
                <>
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  <span>Peer speichern</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => void onBurnAll()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 px-3 py-1.5 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/15 whitespace-nowrap"
            >
              <Flame className="h-3.5 w-3.5" />
              <span>Verlauf vernichten</span>
            </button>
          </div>
        </div>

        {/* Scrollable Message Stream */}
        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
          <div className="mx-auto flex max-w-3xl flex-col gap-4">
            {messages.length === 0 ? (
              <div className="my-12 rounded-xl border border-white/8 bg-[#0B101B] p-8 text-center">
                <Lock className="mx-auto h-6 w-6 text-emerald-400" />
                <h3 className="mt-3 text-base font-semibold text-white">
                  Direkter Ende-zu-Ende-Tunnel bereit
                </h3>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-400">
                  Alle Nachrichten und Dateien werden lokal mit AES-256-GCM
                  verschlüsselt und direkt über WebRTC zwischen euren Public IPs
                  übertragen.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                if (msg.kind === 'system') {
                  return (
                    <div
                      key={msg.id}
                      className="text-center text-xs text-slate-400"
                    >
                      <span>{msg.text}</span>
                      <span className="mx-1.5 text-slate-600">·</span>
                      <span className="font-mono tabular-nums">
                        {formatTime(msg.timestamp)}
                      </span>
                    </div>
                  );
                }

                const isLocal = msg.sender === 'local';
                const remainingSec = msg.expiresAt
                  ? Math.max(0, Math.ceil((msg.expiresAt - nowTick) / 1000))
                  : null;
                const isCipherOpen = expandedCipherIds.has(msg.id);
                const isImage =
                  msg.kind === 'file' &&
                  msg.fileMeta?.mimeType.startsWith('image/') &&
                  msg.fileUrl;

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      isLocal ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[85%] rounded-xl border px-4 py-3 sm:max-w-[72%] ${
                        isLocal
                          ? 'border-cyan-400/25 bg-[#0D1A2B] text-slate-100'
                          : 'border-white/10 bg-[#101624] text-slate-100'
                      }`}
                    >
                      {/* Unboxed metadata header */}
                      <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span
                          className={`font-medium ${
                            isLocal ? 'text-cyan-300' : 'text-emerald-300'
                          }`}
                        >
                          {msg.senderLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatTime(msg.timestamp)}
                        </span>
                        {remainingSec !== null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-mono text-amber-300 tabular-nums">
                              <Flame className="h-3 w-3" />
                              {remainingSec}s
                            </span>
                          </>
                        )}
                      </div>

                      {/* Body */}
                      {msg.kind === 'text' ? (
                        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-100">
                          {msg.text}
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {isImage && (
                            <img
                              src={msg.fileUrl}
                              alt={msg.fileMeta?.name || 'Übertragenes Bild'}
                              referrerPolicy="no-referrer"
                              className="max-h-64 rounded-lg border border-white/10 object-contain"
                            />
                          )}
                          <div className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#080C15] px-3 py-2">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <FileText className="h-4 w-4 shrink-0 text-cyan-300" />
                              <div className="min-w-0">
                                <div className="truncate text-xs font-medium text-slate-100">
                                  {msg.fileMeta?.name}
                                </div>
                                <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                                  {msg.fileMeta
                                    ? formatBytes(msg.fileMeta.size)
                                    : ''}
                                </div>
                              </div>
                            </div>
                            {msg.fileUrl && (
                              <a
                                href={msg.fileUrl}
                                download={msg.fileMeta?.name}
                                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/10 text-cyan-300 transition-colors hover:border-cyan-400/50 hover:bg-cyan-400/10"
                                title="Datei herunterladen"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Footer metadata + cipher inspector trigger */}
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500">
                        <span>
                          {isLocal
                            ? msg.acked
                              ? 'Entschlüsselt bestätigt'
                              : 'Verschlüsselt gesendet'
                            : 'AES-256-GCM verifiziert'}
                        </span>
                        {msg.ivHex && (
                          <button
                            type="button"
                            onClick={() => toggleCipherInspect(msg.id)}
                            className="inline-flex items-center gap-1 font-mono text-slate-400 transition-colors hover:text-cyan-300"
                          >
                            <Terminal className="h-3 w-3" />
                            <span>Chiffrat</span>
                          </button>
                        )}
                      </div>

                      {isCipherOpen && msg.ivHex && (
                        <div className="mt-2 rounded-lg border border-cyan-400/20 bg-[#070B12] p-2.5 font-mono text-[11px] text-slate-300">
                          <div>IV: {msg.ivHex}</div>
                          <div className="mt-0.5 truncate">
                            CT: {msg.ciphertextPreview} ({msg.byteSize} B)
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {remoteTyping && (
              <div className="text-xs text-cyan-300">
                {stats.remoteAlias} schreibt…
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Encrypted Message Composer */}
        <div className="border-t border-white/8 bg-[#0A0F1A] px-4 py-3.5 sm:px-6">
          {sendError && (
            <div className="mx-auto mb-2 max-w-3xl text-xs text-rose-400">
              {sendError}
            </div>
          )}
          <form
            onSubmit={handleSendSubmit}
            className="mx-auto flex max-w-3xl flex-wrap items-center gap-2.5 sm:flex-nowrap"
          >
            <input
              ref={fileInputRef}
              type="file"
              onChange={handleFilePick}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Datei verschlüsselt senden (max. 4 MB)"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#0F1625] text-slate-300 transition-colors hover:border-cyan-400/40 hover:text-cyan-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Paperclip className="h-4 w-4" />
            </button>

            <label className="sr-only" htmlFor="burn-timer-select">
              Selbstzerstörung nach
            </label>
            <select
              id="burn-timer-select"
              value={burnSeconds}
              onChange={(e) => setBurnSeconds(Number(e.target.value))}
              title="Nachricht nach Ablauf automatisch löschen"
              className="h-10 shrink-0 rounded-lg border border-white/10 bg-[#0F1625] px-2.5 font-mono text-xs text-slate-300 focus:border-cyan-400 focus:outline-none"
            >
              <option value={0}>Timer: Aus</option>
              <option value={15}>15s Burn</option>
              <option value={60}>60s Burn</option>
              <option value={300}>5m Burn</option>
            </select>

            <input
              type="text"
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
              placeholder="Verschlüsselte Nachricht schreiben…"
              className="h-10 min-w-[180px] flex-1 rounded-lg border border-white/12 bg-[#0F1625] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/50"
            />

            <button
              type="submit"
              disabled={!draft.trim()}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-cyan-400 px-4 text-sm font-semibold text-[#05080E] transition-all duration-150 hover:bg-cyan-300 neon-glow-cyan disabled:opacity-40 whitespace-nowrap"
            >
              <span>Senden</span>
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      </section>
    );
  }

  // --- PRE-CONNECTION / SERVERLESS HANDSHAKE STUDIO ---
  return (
    <section className="flex-1 overflow-y-auto bg-cyber-grid px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="space-y-2">
          <h1 className="text-balance text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Direkte Peer-to-Peer-Verbindung ohne zentralen Server
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-slate-400">
            Verbinde zwei Browser direkt über ihre öffentliche IP-Adresse.
            WebRTC öffnet einen direkten UDP/DTLS-Datenkanal, während WebCrypto
            einen ephemeren AES-256-GCM-Schlüssel nur zwischen beiden Geräten
            aushandelt.
          </p>
        </div>

        {/* Visual Topology Anchor */}
        <P2PTopologySvg
          localIp={networkInfo?.publicIp ?? networkInfo?.localIp ?? null}
          targetIp={targetIpInput}
          phase={phase}
        />

        {errorMessage && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {errorMessage}
          </div>
        )}

        {qrInviteStatusNote && (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-400/35 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">
            <Smartphone className="h-4 w-4 shrink-0 text-emerald-300" />
            <span>{qrInviteStatusNote}</span>
          </div>
        )}

        {/* Two-column Serverless Handshake Workbench */}
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Left Panel: Generated Outgoing Offer or Answer */}
          <div className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#0B101B] p-6">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-white">
                  {generatedTokenKind === 'answer'
                    ? '1. Antwort-QR-Code für Initiator'
                    : generatedTokenKind === 'offer'
                      ? '1. Smartphone-Einladung per QR-Code'
                      : '1. Direkt-IP oder QR-Einladung starten'}
                </h2>
                {generatedTokenKind && (
                  <span className="font-mono text-xs text-cyan-300">
                    {generatedTokenKind === 'offer' ? 'INVITE' : 'ANSWER'}
                  </span>
                )}
              </div>

              {!generatedToken ? (
                <div className="mt-4 space-y-4 text-sm leading-relaxed text-slate-400">
                  <p>
                    Gib links eine{' '}
                    <span className="font-medium text-slate-200">
                      Public IP
                    </span>{' '}
                    ein oder erstelle direkt einen{' '}
                    <span className="font-medium text-cyan-300">
                      Smartphone-QR-Code
                    </span>
                    . Beim Scannen mit der Handy-Kamera öffnet sich die App
                    automatisch mit der verschlüsselten Einladung.
                  </p>
                  <button
                    type="button"
                    disabled={phase === 'gathering' || phase === 'connecting'}
                    onClick={onCreateQrInvite}
                    className="inline-flex items-center gap-2 rounded-lg bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-[#05080E] transition-all duration-150 hover:bg-cyan-300 neon-glow-cyan disabled:opacity-40"
                  >
                    <QrCode className="h-4 w-4" />
                    <span>
                      {phase === 'gathering'
                        ? 'Erstelle QR-Einladung…'
                        : 'QR-Code zum Einladen erzeugen'}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
                    <QrCodeView
                      value={shareableQrUrl}
                      size={204}
                      caption={
                        generatedTokenKind === 'offer'
                          ? 'Mit Smartphone-Kamera scannen'
                          : 'Vom Initiator scannen lassen'
                      }
                    />
                    <div className="min-w-0 flex-1 space-y-3">
                      <p className="text-xs leading-relaxed text-slate-300">
                        {generatedTokenKind === 'offer'
                          ? 'Scanne diesen QR-Code mit der Smartphone-Kamera. Das Smartphone öffnet automatisch diese App und zeigt danach seinen Antwort-QR-Code.'
                          : 'Lasse den Initiator diesen Antwort-QR-Code scannen (oder sende ihm den Link/Code). Danach startet der direkte P2P-Chat.'}
                      </p>
                      <textarea
                        readOnly
                        rows={3}
                        value={generatedToken}
                        aria-label="Generierter Handshake-Code"
                        className="w-full resize-none rounded-lg border border-white/10 bg-[#06090F] p-2.5 font-mono text-xs text-cyan-200 focus:outline-none"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={handleCopyShareUrl}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-400/10 px-3 py-2 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-400/20"
                        >
                          {copiedUrl ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                              <span>Link kopiert</span>
                            </>
                          ) : (
                            <>
                              <Link2 className="h-3.5 w-3.5" />
                              <span>Einladungs-Link</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={handleCopyToken}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#0E1523] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400/40 hover:text-cyan-200"
                        >
                          {copiedToken ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                              <span>Code kopiert</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Code kopieren</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-5 border-t border-white/8 pt-4 text-xs text-slate-400">
              <span>ECDH P-256 Schlüsseltausch</span>
              <span className="mx-2 text-slate-600">·</span>
              <span>AES-256-GCM</span>
              <span className="mx-2 text-slate-600">·</span>
              <span>DTLS 1.3</span>
            </div>
          </div>

          {/* Right Panel: Incoming Token Acceptor + Camera Scanner */}
          <div className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#0B101B] p-6">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-white">
                  {phase === 'awaiting_answer' &&
                  generatedTokenKind === 'offer'
                    ? '2. Antwort-QR-Code des Smartphones scannen'
                    : '2. Einladung scannen oder einfügen'}
                </h2>
                <button
                  type="button"
                  onClick={onOpenQrScanner}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-400/10 px-3 py-1.5 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-400/20 whitespace-nowrap"
                >
                  <ScanLine className="h-3.5 w-3.5" />
                  <span>Kamera-Scanner</span>
                </button>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                {phase === 'awaiting_answer' && generatedTokenKind === 'offer'
                  ? 'Scanne den Antwort-QR-Code vom Smartphone mit deiner Kamera oder füge den erhaltenen Link/Code hier ein.'
                  : 'Scanne einen QR-Code direkt in der App oder füge einen erhaltenen Einladungs-Link bzw. AEGIS1-Code ein.'}
              </p>

              <form onSubmit={handleApplyToken} className="mt-4 space-y-3">
                <textarea
                  ref={pasteRef}
                  rows={5}
                  value={pasteToken}
                  onChange={(e) => {
                    setPasteToken(e.target.value);
                    if (tokenError) setTokenError(null);
                  }}
                  placeholder="AEGIS1Z:… oder https://…/#invite=…"
                  className="w-full resize-none rounded-lg border border-white/12 bg-[#06090F] p-3 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/50"
                />
                {tokenError && (
                  <p className="text-xs text-rose-400">{tokenError}</p>
                )}
                <button
                  type="submit"
                  disabled={isApplyingToken || !pasteToken.trim()}
                  className="w-full rounded-lg border border-emerald-400/40 bg-emerald-400/15 px-4 py-2.5 text-sm font-semibold text-emerald-200 transition-colors hover:bg-emerald-400/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:opacity-40"
                >
                  {isApplyingToken
                    ? 'Verarbeite Handshake…'
                    : phase === 'awaiting_answer' &&
                        generatedTokenKind === 'offer'
                      ? 'Direktverbindung aktivieren'
                      : 'Einladung annehmen & Antwort erzeugen'}
                </button>
              </form>
            </div>

            <div className="mt-5 border-t border-white/8 pt-4 text-xs text-slate-400">
              <span>Serverlose Signalisierung</span>
              <span className="mx-2 text-slate-600">·</span>
              <span>Keine Datenbank</span>
              <span className="mx-2 text-slate-600">·</span>
              <span>Zero Telemetry</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
