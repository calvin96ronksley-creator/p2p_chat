import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChatWorkspace } from './components/ChatWorkspace';
import { CryptoVaultView } from './components/CryptoVaultView';
import { NetworkInspectorView } from './components/NetworkInspectorView';
import { NodeSidebar } from './components/NodeSidebar';
import { ProtocolLogView } from './components/ProtocolLogView';
import { QrScannerModal } from './components/QrScannerModal';
import { TopBar, type ActiveTab } from './components/TopBar';
import { decodeHandshakeToken } from './crypto/e2ee';
import { discoverPublicNetwork } from './network/ipDiscovery';
import { P2PSessionManager } from './network/p2pSession';
import type {
  ActivePeerStats,
  ChatMessage,
  ConnectionPhase,
  DiscoveredNetworkInfo,
  HandshakePacket,
  PeerContact,
  ProtocolEvent,
} from './types/p2p';

const ALIAS_STORAGE_KEY = 'aegis_local_alias_v1';
const CONTACTS_STORAGE_KEY = 'aegis_peer_contacts_v1';

function loadSavedAlias(): string {
  try {
    return localStorage.getItem(ALIAS_STORAGE_KEY) || 'Knoten-Alpha';
  } catch {
    return 'Knoten-Alpha';
  }
}

function loadSavedContacts(): PeerContact[] {
  try {
    const raw = localStorage.getItem(CONTACTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PeerContact[]) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const nodeId = useMemo(
    () => `node-${crypto.randomUUID().slice(0, 8)}`,
    []
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>('chat');
  const [alias, setAlias] = useState<string>(loadSavedAlias);
  const [contacts, setContacts] = useState<PeerContact[]>(loadSavedContacts);

  const [networkInfo, setNetworkInfo] = useState<DiscoveredNetworkInfo | null>(
    null
  );
  const [isDiscoveringIp, setIsDiscoveringIp] = useState(true);

  const [targetIpInput, setTargetIpInput] = useState('');
  const [phase, setPhase] = useState<ConnectionPhase>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [generatedToken, setGeneratedToken] = useState('');
  const [generatedTokenKind, setGeneratedTokenKind] = useState<
    'offer' | 'answer' | null
  >(null);
  const [receiveModalTrigger, setReceiveModalTrigger] = useState(0);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [qrInviteStatusNote, setQrInviteStatusNote] = useState<string | null>(
    null
  );

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [remoteTyping, setRemoteTyping] = useState(false);
  const [stats, setStats] = useState<ActivePeerStats | null>(null);
  const [protocolEvents, setProtocolEvents] = useState<ProtocolEvent[]>([]);

  const ipInputRef = useRef<HTMLInputElement | null>(null);
  const sessionRef = useRef<P2PSessionManager | null>(null);

  const appendEvent = useCallback((evt: ProtocolEvent) => {
    setProtocolEvents((prev) => [evt, ...prev].slice(0, 150));
  }, []);

  // Initialize P2P Session Manager once
  useEffect(() => {
    const manager = new P2PSessionManager(nodeId, alias, {
      onPhaseChange: (nextPhase, errMsg) => {
        setPhase(nextPhase);
        if (errMsg) {
          setErrorMessage(errMsg);
        } else if (nextPhase === 'connected' || nextPhase === 'idle') {
          setErrorMessage(null);
        }
      },
      onMessage: (msg) => {
        setMessages((prev) => [...prev, msg]);
      },
      onMessageAck: (msgId) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, acked: true } : m))
        );
      },
      onBurnAllRemote: () => {
        setMessages([
          {
            id: `sys-${Date.now()}`,
            sender: 'system',
            senderLabel: 'System',
            kind: 'system',
            text: 'Verlauf wurde vom Gesprächspartner vollständig gelöscht',
            timestamp: Date.now(),
            acked: true,
          },
        ]);
      },
      onRemoteTyping: (typing) => setRemoteTyping(typing),
      onStatsUpdate: (nextStats) => setStats(nextStats),
      onProtocolEvent: appendEvent,
      onTokenReady: (token, kind) => {
        setGeneratedToken(token);
        setGeneratedTokenKind(kind);
      },
    });

    sessionRef.current = manager;
    return () => {
      manager.destroy();
      sessionRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeId, appendEvent]);

  // Keep alias & discovered Public IP synced with P2PSessionManager
  useEffect(() => {
    try {
      localStorage.setItem(ALIAS_STORAGE_KEY, alias);
    } catch {
      // ignore storage errors
    }
    sessionRef.current?.updateIdentity(
      alias,
      networkInfo?.publicIp || '0.0.0.0'
    );
  }, [alias, networkInfo?.publicIp]);

  // Persist peer contacts locally
  useEffect(() => {
    try {
      localStorage.setItem(CONTACTS_STORAGE_KEY, JSON.stringify(contacts));
    } catch {
      // ignore
    }
  }, [contacts]);

  // Discover own Public IP via WebRTC STUN
  const runIpDiscovery = useCallback(async () => {
    setIsDiscoveringIp(true);
    try {
      const info = await discoverPublicNetwork();
      setNetworkInfo(info);
      appendEvent({
        id: `disc-${Date.now()}`,
        timestamp: Date.now(),
        layer: 'ICE',
        message: info.publicIp
          ? `Öffentliche IP via STUN ermittelt: ${info.publicIp}`
          : 'Keine öffentliche STUN-IP ermittelbar',
        detail: info.natHint,
      });
    } finally {
      setIsDiscoveringIp(false);
    }
  }, [appendEvent]);

  useEffect(() => {
    void runIpDiscovery();
  }, [runIpDiscovery]);

  // Auto-remove expired Burn-After-Read messages
  useEffect(() => {
    const hasTimed = messages.some((m) => typeof m.expiresAt === 'number');
    if (!hasTimed) return;

    const timer = window.setInterval(() => {
      const now = Date.now();
      setMessages((prev) =>
        prev.filter((m) => !m.expiresAt || m.expiresAt > now)
      );
    }, 1000);

    return () => window.clearInterval(timer);
  }, [messages]);

  const handleCreateQrInvite = async () => {
    if (!sessionRef.current) return;
    setActiveTab('chat');
    setErrorMessage(null);
    setQrInviteStatusNote(null);
    setGeneratedToken('');
    setGeneratedTokenKind(null);
    try {
      await sessionRef.current.createQrInvite();
    } catch (err) {
      setPhase('error');
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'QR-Einladung konnte nicht erstellt werden.'
      );
    }
  };

  const handleConnectByIp = async (ip: string, port: number | null) => {
    if (!sessionRef.current) return;
    setActiveTab('chat');
    setErrorMessage(null);
    setQrInviteStatusNote(null);
    setGeneratedToken('');
    setGeneratedTokenKind(null);
    try {
      await sessionRef.current.connectByPublicIp(ip, port);
    } catch (err) {
      setPhase('error');
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Direktverbindung konnte nicht initialisiert werden.'
      );
    }
  };

  const processScannedOrHashToken = useCallback(async (rawInput: string) => {
    if (!sessionRef.current) return;
    setActiveTab('chat');
    setErrorMessage(null);
    try {
      const packet = await decodeHandshakeToken<HandshakePacket>(rawInput);
      if (packet.kind === 'offer') {
        await sessionRef.current.acceptOfferAndCreateAnswer(rawInput);
        setQrInviteStatusNote(
          `Einladung von „${packet.senderAlias || 'Peer'}“ geladen — zeige jetzt diesen Antwort-QR-Code zum Scannen.`
        );
      } else if (packet.kind === 'answer') {
        await sessionRef.current.acceptRemoteAnswer(rawInput);
        setQrInviteStatusNote(
          `Antwort von „${packet.senderAlias || 'Peer'}“ erkannt — baue direkte P2P-Verbindung auf…`
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'QR-Code enthält keine gültige AEGIS-Einladung.'
      );
    }
  }, []);

  // Automatically process #invite=... or #answer=... when opened from a smartphone camera scan
  useEffect(() => {
    const consumeHash = () => {
      const hash = window.location.hash;
      if (!hash) return;
      if (hash.startsWith('#invite=') || hash.startsWith('#answer=')) {
        const fullHash = hash;
        window.history.replaceState(
          null,
          '',
          window.location.pathname + window.location.search
        );
        void processScannedOrHashToken(fullHash);
      }
    };

    consumeHash();
    window.addEventListener('hashchange', consumeHash);
    return () => window.removeEventListener('hashchange', consumeHash);
  }, [processScannedOrHashToken]);

  const handleAcceptOfferToken = async (token: string) => {
    if (!sessionRef.current) return;
    setErrorMessage(null);
    setQrInviteStatusNote(null);
    await sessionRef.current.acceptOfferAndCreateAnswer(token);
  };

  const handleAcceptAnswerToken = async (token: string) => {
    if (!sessionRef.current) return;
    setErrorMessage(null);
    setQrInviteStatusNote(null);
    await sessionRef.current.acceptRemoteAnswer(token);
  };

  const handleSendMessage = async (text: string, burnSeconds?: number) => {
    if (!sessionRef.current) return;
    const msg = await sessionRef.current.sendTextMessage(text, burnSeconds);
    setMessages((prev) => [...prev, msg]);
  };

  const handleSendFile = async (file: File, burnSeconds?: number) => {
    if (!sessionRef.current) return;
    const msg = await sessionRef.current.sendFile(file, burnSeconds);
    setMessages((prev) => [...prev, msg]);
  };

  const handleBurnAll = async () => {
    if (sessionRef.current) {
      await sessionRef.current.sendBurnAll();
    }
    setMessages([
      {
        id: `sys-${Date.now()}`,
        sender: 'system',
        senderLabel: 'System',
        kind: 'system',
        text: 'Nachrichtenverlauf auf beiden Geräten vernichtet',
        timestamp: Date.now(),
        acked: true,
      },
    ]);
  };

  const handlePrimaryHeaderAction = () => {
    const isConnectedOrPending =
      phase === 'connected' ||
      phase === 'connecting' ||
      phase === 'awaiting_answer' ||
      phase === 'gathering';

    if (isConnectedOrPending) {
      sessionRef.current?.disconnect();
      setGeneratedToken('');
      setGeneratedTokenKind(null);
      setQrInviteStatusNote(null);
      setRemoteTyping(false);
    } else {
      setActiveTab('chat');
      ipInputRef.current?.focus();
    }
  };

  const handleSavePeer = () => {
    if (!stats) return;
    setContacts((prev) => {
      const existingIdx = prev.findIndex(
        (c) => c.publicIp === stats.remoteIp
      );
      const entry: PeerContact = {
        id: existingIdx >= 0 ? prev[existingIdx].id : `peer-${Date.now()}`,
        alias: stats.remoteAlias,
        publicIp: stats.remoteIp,
        port: stats.remotePort ?? undefined,
        safetyFingerprint: stats.safetyFingerprint,
        verified: stats.fingerprintVerified,
        lastConnectedAt: Date.now(),
      };
      if (existingIdx >= 0) {
        const copy = [...prev];
        copy[existingIdx] = entry;
        return copy;
      }
      return [entry, ...prev];
    });
  };

  const handleVerifyFingerprint = () => {
    sessionRef.current?.setFingerprintVerified(true);
    if (stats) {
      setContacts((prev) =>
        prev.map((c) =>
          c.publicIp === stats.remoteIp
            ? {
                ...c,
                verified: true,
                safetyFingerprint: stats.safetyFingerprint,
              }
            : c
        )
      );
    }
  };

  const peerSaved = Boolean(
    stats && contacts.some((c) => c.publicIp === stats.remoteIp)
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#06090F] text-slate-100 lg:h-screen lg:overflow-hidden">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        phase={phase}
        onPrimaryAction={handlePrimaryHeaderAction}
      />

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <NodeSidebar
          alias={alias}
          onAliasChange={setAlias}
          networkInfo={networkInfo}
          isDiscoveringIp={isDiscoveringIp}
          onRefreshIp={() => void runIpDiscovery()}
          targetIpInput={targetIpInput}
          onTargetIpChange={setTargetIpInput}
          onConnectByIp={(ip, port) => void handleConnectByIp(ip, port)}
          onCreateQrInvite={() => void handleCreateQrInvite()}
          onOpenQrScanner={() => setIsScannerOpen(true)}
          onOpenReceiveToken={() => {
            setActiveTab('chat');
            setReceiveModalTrigger((n) => n + 1);
          }}
          phase={phase}
          contacts={contacts}
          onSelectContact={(c) => {
            setTargetIpInput(c.port ? `${c.publicIp}:${c.port}` : c.publicIp);
            setActiveTab('chat');
            ipInputRef.current?.focus();
          }}
          onDeleteContact={(id) =>
            setContacts((prev) => prev.filter((c) => c.id !== id))
          }
          ipInputRef={ipInputRef}
        />

        <main className="flex min-h-0 flex-1 flex-col">
          {activeTab === 'chat' && (
            <ChatWorkspace
              phase={phase}
              errorMessage={errorMessage}
              networkInfo={networkInfo}
              targetIpInput={targetIpInput}
              generatedToken={generatedToken}
              generatedTokenKind={generatedTokenKind}
              receiveModalTrigger={receiveModalTrigger}
              onAcceptOfferToken={handleAcceptOfferToken}
              onAcceptAnswerToken={handleAcceptAnswerToken}
              onCreateQrInvite={() => void handleCreateQrInvite()}
              onOpenQrScanner={() => setIsScannerOpen(true)}
              qrInviteStatusNote={qrInviteStatusNote}
              messages={messages}
              onSendMessage={handleSendMessage}
              onSendFile={handleSendFile}
              onTypingChange={(typing) => {
                void sessionRef.current?.sendTyping(typing);
              }}
              remoteTyping={remoteTyping}
              stats={stats}
              onSavePeer={handleSavePeer}
              peerSaved={peerSaved}
              onBurnAll={handleBurnAll}
              onOpenKeysTab={() => setActiveTab('keys')}
            />
          )}

          {activeTab === 'network' && (
            <NetworkInspectorView
              networkInfo={networkInfo}
              isDiscovering={isDiscoveringIp}
              onRefresh={() => void runIpDiscovery()}
            />
          )}

          {activeTab === 'keys' && (
            <CryptoVaultView
              phase={phase}
              stats={stats}
              nodeId={nodeId}
              onVerifyFingerprint={handleVerifyFingerprint}
              onRotateKeys={async () => {
                if (sessionRef.current) {
                  await sessionRef.current.rotateKeys();
                }
              }}
            />
          )}

          {activeTab === 'protocol' && (
            <ProtocolLogView
              events={protocolEvents}
              onClear={() => setProtocolEvents([])}
            />
          )}
        </main>
      </div>

      <QrScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onDetected={(raw) => {
          setIsScannerOpen(false);
          void processScannedOrHashToken(raw);
        }}
      />
    </div>
  );
}
