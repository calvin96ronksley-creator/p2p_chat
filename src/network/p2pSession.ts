import {
  computeSafetyFingerprint,
  decodeHandshakeToken,
  decryptToUtf8,
  deriveAesGcmSharedKey,
  encodeHandshakeToken,
  encryptUtf8,
  generateEcdhKeyBundle,
  importRemoteEcdhPublicKey,
  toBase64Url,
  fromBase64Url,
  type LocalKeyBundle,
} from '../crypto/e2ee';
import type {
  ActivePeerStats,
  ChatFileMeta,
  ChatMessage,
  ConnectionPhase,
  HandshakePacket,
  ProtocolEvent,
} from '../types/p2p';
import { PUBLIC_STUN_SERVERS, parseCandidateLine } from './ipDiscovery';

type WireEnvelope =
  | {
      type: 'cipher';
      iv: string;
      ct: string;
    };

type DecryptedInnerPayload =
  | { kind: 'text'; id: string; text: string; sentAt: number; burnSeconds?: number }
  | {
      kind: 'file';
      id: string;
      meta: ChatFileMeta;
      dataB64: string;
      sentAt: number;
      burnSeconds?: number;
    }
  | { kind: 'ack'; msgId: string }
  | { kind: 'typing'; isTyping: boolean }
  | { kind: 'ping'; ts: number }
  | { kind: 'pong'; ts: number }
  | { kind: 'burn_all' };

type LocalMeshSignal =
  | {
      type: 'mesh_probe';
      fromNodeId: string;
      fromAlias: string;
      fromPublicIp: string;
      targetIp: string;
    }
  | {
      type: 'mesh_probe_ack';
      fromNodeId: string;
      fromAlias: string;
      fromPublicIp: string;
      toNodeId: string;
    }
  | {
      type: 'mesh_offer';
      fromNodeId: string;
      toNodeId: string;
      token: string;
    }
  | {
      type: 'mesh_answer';
      fromNodeId: string;
      toNodeId: string;
      token: string;
    };

export interface P2PSessionCallbacks {
  onPhaseChange: (phase: ConnectionPhase, errorMsg?: string) => void;
  onMessage: (msg: ChatMessage) => void;
  onMessageAck: (msgId: string) => void;
  onBurnAllRemote: () => void;
  onRemoteTyping: (isTyping: boolean) => void;
  onStatsUpdate: (stats: ActivePeerStats | null) => void;
  onProtocolEvent: (evt: ProtocolEvent) => void;
  onTokenReady: (token: string, kind: 'offer' | 'answer') => void;
}

const MESH_CHANNEL_NAME = 'aegis-direct-ip-mesh-v1';

export class P2PSessionManager {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private localKeys: LocalKeyBundle | null = null;
  private sharedAesKey: CryptoKey | null = null;
  private safetyFingerprint = '';
  private remotePublicRaw: Uint8Array | null = null;

  private nodeId: string;
  private localAlias: string;
  private localPublicIp = '0.0.0.0';
  private remoteAlias = 'Peer';
  private remoteIp = '';
  private remotePort: number | null = null;
  private remoteNodeId = '';

  private bytesSent = 0;
  private bytesReceived = 0;
  private messagesEncrypted = 0;
  private lastRttMs: number | null = null;
  private fingerprintVerified = false;

  private pingTimer: number | null = null;
  private statsTimer: number | null = null;
  private broadcast: BroadcastChannel | null = null;

  private callbacks: P2PSessionCallbacks;

  constructor(nodeId: string, localAlias: string, callbacks: P2PSessionCallbacks) {
    this.nodeId = nodeId;
    this.localAlias = localAlias;
    this.callbacks = callbacks;
    this.initBroadcastMesh();
  }

  public updateIdentity(alias: string, publicIp: string) {
    this.localAlias = alias;
    this.localPublicIp = publicIp;
  }

  public setFingerprintVerified(verified: boolean) {
    this.fingerprintVerified = verified;
    this.emitStats();
  }

  private logEvent(
    layer: ProtocolEvent['layer'],
    message: string,
    detail?: string
  ) {
    this.callbacks.onProtocolEvent({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      layer,
      message,
      detail,
    });
  }

  private initBroadcastMesh() {
    if (typeof BroadcastChannel === 'undefined') return;
    this.broadcast = new BroadcastChannel(MESH_CHANNEL_NAME);
    this.broadcast.onmessage = async (event: MessageEvent<LocalMeshSignal>) => {
      const sig = event.data;
      if (!sig || sig.fromNodeId === this.nodeId) return;

      if (sig.type === 'mesh_probe') {
        const cleanedTarget = sig.targetIp.split(':')[0]?.trim();
        const matchesIp =
          cleanedTarget === this.localPublicIp ||
          cleanedTarget === '127.0.0.1' ||
          cleanedTarget === 'localhost' ||
          cleanedTarget === this.nodeId;

        if (matchesIp && !this.pc) {
          this.logEvent(
            'ICE',
            `Direktanfrage für IP ${cleanedTarget} erkannt`,
            `Peer ${sig.fromAlias} (${sig.fromNodeId.slice(0, 6)})`
          );
          this.broadcast?.postMessage({
            type: 'mesh_probe_ack',
            fromNodeId: this.nodeId,
            fromAlias: this.localAlias,
            fromPublicIp: this.localPublicIp,
            toNodeId: sig.fromNodeId,
          } satisfies LocalMeshSignal);
        }
      } else if (sig.type === 'mesh_offer' && sig.toNodeId === this.nodeId) {
        this.logEvent('WEBRTC', 'Eingehendes WebRTC-Angebot empfangen');
        const answerToken = await this.acceptOfferAndCreateAnswer(sig.token);
        this.broadcast?.postMessage({
          type: 'mesh_answer',
          fromNodeId: this.nodeId,
          toNodeId: sig.fromNodeId,
          token: answerToken,
        } satisfies LocalMeshSignal);
      } else if (sig.type === 'mesh_answer' && sig.toNodeId === this.nodeId) {
        this.logEvent('WEBRTC', 'WebRTC-Antwort automatisch empfangen');
        await this.acceptRemoteAnswer(sig.token);
      }
    };
  }

  public async createQrInvite(): Promise<string> {
    this.cleanupConnectionOnly();
    this.callbacks.onPhaseChange('gathering');

    this.remoteIp = 'QR-Einladung';
    this.remotePort = null;

    this.localKeys = await generateEcdhKeyBundle();
    this.logEvent('ECDH', 'Ephemeres P-256 Schlüsselpaar für QR-Einladung generiert');

    const token = await this.createDirectIpOffer('QR-Peer', null);
    this.callbacks.onPhaseChange('awaiting_answer');
    this.callbacks.onTokenReady(token, 'offer');
    return token;
  }

  public async connectByPublicIp(
    targetIpInput: string,
    optionalPort: number | null
  ): Promise<{ mode: 'auto-mesh' | 'token'; token: string }> {
    this.cleanupConnectionOnly();
    this.callbacks.onPhaseChange('gathering');

    this.remoteIp = targetIpInput;
    this.remotePort = optionalPort;

    this.localKeys = await generateEcdhKeyBundle();
    this.logEvent('ECDH', 'Ephemeres P-256 Schlüsselpaar generiert');

    // Probe local multi-tab mesh first (non-blocking 350ms check) so two tabs on
    // the same browser connect instantaneously using real WebRTC + WebCrypto.
    const foundLocalPeer = await this.probeLocalMesh(targetIpInput, 350);

    const token = await this.createDirectIpOffer(targetIpInput, optionalPort);

    if (foundLocalPeer.matched && foundLocalPeer.peerNodeId) {
      this.callbacks.onPhaseChange('connecting');
      this.broadcast?.postMessage({
        type: 'mesh_offer',
        fromNodeId: this.nodeId,
        toNodeId: foundLocalPeer.peerNodeId,
        token,
      } satisfies LocalMeshSignal);
      return { mode: 'auto-mesh', token };
    }

    this.callbacks.onPhaseChange('awaiting_answer');
    this.callbacks.onTokenReady(token, 'offer');
    return { mode: 'token', token };
  }

  private probeLocalMesh(
    targetIp: string,
    waitMs: number
  ): Promise<{ matched: boolean; peerNodeId?: string }> {
    return new Promise((resolve) => {
      if (!this.broadcast) {
        resolve({ matched: false });
        return;
      }

      let resolved = false;
      const onMsg = (event: MessageEvent<LocalMeshSignal>) => {
        const sig = event.data;
        if (sig?.type === 'mesh_probe_ack' && sig.toNodeId === this.nodeId) {
          if (!resolved) {
            resolved = true;
            this.broadcast?.removeEventListener('message', onMsg);
            resolve({ matched: true, peerNodeId: sig.fromNodeId });
          }
        }
      };

      this.broadcast.addEventListener('message', onMsg);
      this.broadcast.postMessage({
        type: 'mesh_probe',
        fromNodeId: this.nodeId,
        fromAlias: this.localAlias,
        fromPublicIp: this.localPublicIp,
        targetIp,
      } satisfies LocalMeshSignal);

      window.setTimeout(() => {
        if (!resolved) {
          resolved = true;
          this.broadcast?.removeEventListener('message', onMsg);
          resolve({ matched: false });
        }
      }, waitMs);
    });
  }

  private async createDirectIpOffer(
    targetIp: string,
    targetPort: number | null
  ): Promise<string> {
    if (!this.localKeys) {
      this.localKeys = await generateEcdhKeyBundle();
    }

    const pc = new RTCPeerConnection({ iceServers: PUBLIC_STUN_SERVERS });
    this.pc = pc;
    this.wirePeerConnectionEvents(pc);

    const dc = pc.createDataChannel('aegis-e2ee', { ordered: true });
    this.dc = dc;
    this.wireDataChannel(dc);

    const gatheredCandidates: string[] = [];
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    await this.waitForIceGathering(pc, gatheredCandidates, 2200);

    // If user explicitly provided a remote Public IP:Port, log direct candidate targeting
    if (targetPort) {
      this.logEvent(
        'ICE',
        `Direktziel ${targetIp}:${targetPort} im Handshake hinterlegt`
      );
    }

    // Deduplicate & keep QR tokens compact by omitting redundant mDNS .local candidates
    // when public srflx or direct IPv4/IPv6 host candidates are present.
    const nonMdns = gatheredCandidates.filter((c) => !c.includes('.local '));
    const compactCandidates = nonMdns.length > 0 ? nonMdns.slice(0, 6) : gatheredCandidates.slice(0, 6);

    const packet: HandshakePacket = {
      v: 1,
      kind: 'offer',
      senderNodeId: this.nodeId,
      senderAlias: this.localAlias,
      senderPublicIp: this.localPublicIp,
      targetPublicIp: targetPort ? `${targetIp}:${targetPort}` : targetIp,
      ecdhPublicJwk: this.localKeys.publicJwk,
      sdp: pc.localDescription?.sdp ?? offer.sdp ?? '',
      candidates: compactCandidates,
      createdAt: Date.now(),
    };

    this.logEvent(
      'WEBRTC',
      `Offer erzeugt (${gatheredCandidates.length} ICE-Kandidaten)`,
      `Ziel: ${packet.targetPublicIp}`
    );

    return encodeHandshakeToken(packet);
  }

  public async acceptOfferAndCreateAnswer(rawOfferToken: string): Promise<string> {
    this.cleanupConnectionOnly();
    this.callbacks.onPhaseChange('gathering');

    const packet = await decodeHandshakeToken<HandshakePacket>(rawOfferToken);
    if (packet.v !== 1 || packet.kind !== 'offer') {
      throw new Error('Erwartet wurde ein gültiger Einladungs-Code (Offer).');
    }

    this.localKeys = await generateEcdhKeyBundle();
    this.remoteAlias = packet.senderAlias || 'Peer';
    this.remoteIp = packet.senderPublicIp || 'Unbekannt';
    this.remoteNodeId = packet.senderNodeId;

    // Derive shared AES-256-GCM key immediately from peer's ECDH public JWK
    const imported = await importRemoteEcdhPublicKey(packet.ecdhPublicJwk);
    this.remotePublicRaw = imported.raw;
    this.sharedAesKey = await deriveAesGcmSharedKey(
      this.localKeys.keyPair.privateKey,
      imported.key
    );
    this.safetyFingerprint = await computeSafetyFingerprint(
      this.localKeys.publicRaw,
      this.remotePublicRaw
    );
    this.logEvent(
      'ECDH',
      'AES-256-GCM Sitzungsschlüssel abgeleitet',
      `Fingerprint: ${this.safetyFingerprint}`
    );

    const pc = new RTCPeerConnection({ iceServers: PUBLIC_STUN_SERVERS });
    this.pc = pc;
    this.wirePeerConnectionEvents(pc);

    pc.ondatachannel = (ev) => {
      this.dc = ev.channel;
      this.wireDataChannel(ev.channel);
    };

    await pc.setRemoteDescription({ type: 'offer', sdp: packet.sdp });

    for (const c of packet.candidates) {
      try {
        await pc.addIceCandidate({ candidate: c, sdpMid: '0', sdpMLineIndex: 0 });
      } catch {
        // Ignore incompatible candidate formats
      }
    }

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    const gatheredCandidates: string[] = [];
    await this.waitForIceGathering(pc, gatheredCandidates, 2200);

    const nonMdns = gatheredCandidates.filter((c) => !c.includes('.local '));
    const compactCandidates = nonMdns.length > 0 ? nonMdns.slice(0, 6) : gatheredCandidates.slice(0, 6);

    const answerPacket: HandshakePacket = {
      v: 1,
      kind: 'answer',
      senderNodeId: this.nodeId,
      senderAlias: this.localAlias,
      senderPublicIp: this.localPublicIp,
      targetPublicIp: packet.senderPublicIp,
      ecdhPublicJwk: this.localKeys.publicJwk,
      sdp: pc.localDescription?.sdp ?? answer.sdp ?? '',
      candidates: compactCandidates,
      createdAt: Date.now(),
    };

    const answerToken = await encodeHandshakeToken(answerPacket);
    this.callbacks.onPhaseChange('connecting');
    this.callbacks.onTokenReady(answerToken, 'answer');
    this.logEvent(
      'WEBRTC',
      `Antwort-Code erstellt (${gatheredCandidates.length} ICE-Kandidaten)`
    );

    return answerToken;
  }

  public async acceptRemoteAnswer(rawAnswerToken: string): Promise<void> {
    if (!this.pc || !this.localKeys) {
      throw new Error('Keine aktive Offer-Sitzung vorhanden. Bitte zuerst eine Verbindung starten.');
    }

    const packet = await decodeHandshakeToken<HandshakePacket>(rawAnswerToken);
    if (packet.v !== 1 || packet.kind !== 'answer') {
      throw new Error('Erwartet wurde ein gültiger Antwort-Code (Answer).');
    }

    this.remoteAlias = packet.senderAlias || 'Peer';
    if (packet.senderPublicIp && packet.senderPublicIp !== '0.0.0.0') {
      this.remoteIp = packet.senderPublicIp;
    }
    this.remoteNodeId = packet.senderNodeId;

    const imported = await importRemoteEcdhPublicKey(packet.ecdhPublicJwk);
    this.remotePublicRaw = imported.raw;
    this.sharedAesKey = await deriveAesGcmSharedKey(
      this.localKeys.keyPair.privateKey,
      imported.key
    );
    this.safetyFingerprint = await computeSafetyFingerprint(
      this.localKeys.publicRaw,
      this.remotePublicRaw
    );
    this.logEvent(
      'ECDH',
      'AES-256-GCM Sitzungsschlüssel abgeleitet',
      `Fingerprint: ${this.safetyFingerprint}`
    );

    this.callbacks.onPhaseChange('connecting');
    await this.pc.setRemoteDescription({ type: 'answer', sdp: packet.sdp });

    for (const c of packet.candidates) {
      try {
        await this.pc.addIceCandidate({ candidate: c, sdpMid: '0', sdpMLineIndex: 0 });
      } catch {
        // Ignore non-matching candidates
      }
    }
  }

  private waitForIceGathering(
    pc: RTCPeerConnection,
    collector: string[],
    timeoutMs: number
  ): Promise<void> {
    return new Promise((resolve) => {
      let finished = false;
      const done = () => {
        if (!finished) {
          finished = true;
          resolve();
        }
      };
      const timer = window.setTimeout(done, timeoutMs);

      pc.onicecandidate = (e) => {
        if (!e.candidate) {
          window.clearTimeout(timer);
          done();
          return;
        }
        if (e.candidate.candidate) {
          collector.push(e.candidate.candidate);
          const parsed = parseCandidateLine(e.candidate.candidate);
          if (parsed) {
            this.logEvent(
              'ICE',
              `Kandidat: ${parsed.type.toUpperCase()} ${parsed.address}:${parsed.port}`,
              parsed.protocol.toUpperCase()
            );
          }
        }
      };

      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') {
          window.clearTimeout(timer);
          done();
        }
      };
    });
  }

  private wirePeerConnectionEvents(pc: RTCPeerConnection) {
    pc.onconnectionstatechange = () => {
      this.logEvent('WEBRTC', `Verbindungsstatus: ${pc.connectionState}`);
      if (pc.connectionState === 'connected') {
        this.callbacks.onPhaseChange('connected');
        this.emitStats();
      } else if (pc.connectionState === 'failed') {
        this.callbacks.onPhaseChange(
          'error',
          'Direkte P2P-Verbindung fehlgeschlagen (NAT/Firewall blockiert UDP).'
        );
      } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'closed') {
        this.callbacks.onPhaseChange('disconnected');
        this.stopTimers();
      }
    };
  }

  private wireDataChannel(dc: RTCDataChannel) {
    dc.onopen = () => {
      this.logEvent(
        'CHANNEL',
        'RTCDataChannel geöffnet — Direkte P2P-Leitung aktiv',
        'DTLS + AES-256-GCM'
      );
      this.callbacks.onPhaseChange('connected');
      this.startTimers();
      this.emitStats();
    };

    dc.onclose = () => {
      this.logEvent('CHANNEL', 'RTCDataChannel geschlossen');
      this.callbacks.onPhaseChange('disconnected');
      this.stopTimers();
    };

    dc.onmessage = async (event: MessageEvent<string>) => {
      if (!this.sharedAesKey) return;
      try {
        const envelope = JSON.parse(event.data) as WireEnvelope;
        if (envelope.type !== 'cipher') return;

        this.bytesReceived += event.data.length;
        const plainJson = await decryptToUtf8(
          this.sharedAesKey,
          envelope.iv,
          envelope.ct
        );
        const payload = JSON.parse(plainJson) as DecryptedInnerPayload;

        if (payload.kind === 'ping') {
          await this.sendEncryptedInner({ kind: 'pong', ts: payload.ts });
          return;
        }
        if (payload.kind === 'pong') {
          this.lastRttMs = Math.max(1, Math.round(performance.now() - payload.ts));
          this.emitStats();
          return;
        }
        if (payload.kind === 'typing') {
          this.callbacks.onRemoteTyping(payload.isTyping);
          return;
        }
        if (payload.kind === 'ack') {
          this.callbacks.onMessageAck(payload.msgId);
          return;
        }
        if (payload.kind === 'burn_all') {
          this.callbacks.onBurnAllRemote();
          return;
        }

        const ivPreview = envelope.iv.slice(0, 10).toUpperCase();
        const ctPreview = `${envelope.ct.slice(0, 14)}…`;

        if (payload.kind === 'text') {
          this.callbacks.onMessage({
            id: payload.id,
            sender: 'remote',
            senderLabel: this.remoteAlias,
            kind: 'text',
            text: payload.text,
            timestamp: payload.sentAt,
            acked: true,
            ivHex: ivPreview,
            ciphertextPreview: ctPreview,
            byteSize: envelope.ct.length,
            burnSeconds: payload.burnSeconds,
            expiresAt: payload.burnSeconds
              ? Date.now() + payload.burnSeconds * 1000
              : undefined,
          });
          await this.sendEncryptedInner({ kind: 'ack', msgId: payload.id });
          this.logEvent(
            'AES-GCM',
            'Nachricht entschlüsselt & bestätigt',
            `${envelope.ct.length} B Chiffrat`
          );
        } else if (payload.kind === 'file') {
          const rawBytes = fromBase64Url(payload.dataB64);
          const blobCopy = new Uint8Array(rawBytes.byteLength);
          blobCopy.set(rawBytes);
          const blob = new Blob([blobCopy], {
            type: payload.meta.mimeType || 'application/octet-stream',
          });
          const url = URL.createObjectURL(blob);

          this.callbacks.onMessage({
            id: payload.id,
            sender: 'remote',
            senderLabel: this.remoteAlias,
            kind: 'file',
            text: payload.meta.name,
            fileMeta: payload.meta,
            fileUrl: url,
            timestamp: payload.sentAt,
            acked: true,
            ivHex: ivPreview,
            ciphertextPreview: ctPreview,
            byteSize: envelope.ct.length,
            burnSeconds: payload.burnSeconds,
            expiresAt: payload.burnSeconds
              ? Date.now() + payload.burnSeconds * 1000
              : undefined,
          });
          await this.sendEncryptedInner({ kind: 'ack', msgId: payload.id });
          this.logEvent(
            'AES-GCM',
            `Datei empfangen & entschlüsselt: ${payload.meta.name}`,
            `${payload.meta.size} B`
          );
        }
      } catch (err) {
        this.logEvent(
          'AES-GCM',
          'Entschlüsselung fehlgeschlagen',
          err instanceof Error ? err.message : 'Unbekannter Fehler'
        );
      }
    };
  }

  private async sendEncryptedInner(
    inner: DecryptedInnerPayload
  ): Promise<{ ivHex: string; ciphertextPreview: string; byteSize: number } | null> {
    if (!this.dc || this.dc.readyState !== 'open' || !this.sharedAesKey) {
      return null;
    }

    const enc = await encryptUtf8(this.sharedAesKey, JSON.stringify(inner));
    const wire: WireEnvelope = {
      type: 'cipher',
      iv: enc.ivB64,
      ct: enc.ciphertextB64,
    };
    const serialized = JSON.stringify(wire);
    this.dc.send(serialized);

    this.bytesSent += serialized.length;
    this.messagesEncrypted += 1;
    this.emitStats();

    return {
      ivHex: enc.ivHex,
      ciphertextPreview: enc.ciphertextPreview,
      byteSize: enc.byteSize,
    };
  }

  public async sendTextMessage(text: string, burnSeconds?: number): Promise<ChatMessage> {
    const id = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const sentAt = Date.now();
    const meta = await this.sendEncryptedInner({
      kind: 'text',
      id,
      text,
      sentAt,
      burnSeconds,
    });

    if (!meta) {
      throw new Error('Keine aktive verschlüsselte P2P-Verbindung.');
    }

    this.logEvent(
      'AES-GCM',
      'Nachricht mit AES-256-GCM verschlüsselt gesendet',
      `IV ${meta.ivHex.slice(0, 8)}… · ${meta.byteSize} B`
    );

    return {
      id,
      sender: 'local',
      senderLabel: this.localAlias,
      kind: 'text',
      text,
      timestamp: sentAt,
      acked: false,
      ivHex: meta.ivHex,
      ciphertextPreview: meta.ciphertextPreview,
      byteSize: meta.byteSize,
      burnSeconds,
      expiresAt: burnSeconds ? sentAt + burnSeconds * 1000 : undefined,
    };
  }

  public async sendFile(file: File, burnSeconds?: number): Promise<ChatMessage> {
    if (file.size > 4 * 1024 * 1024) {
      throw new Error('Maximale Dateigröße für Direktransfer beträgt 4 MB.');
    }
    const buf = new Uint8Array(await file.arrayBuffer());
    const dataB64 = toBase64Url(buf);
    const id = `file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const sentAt = Date.now();

    const meta = await this.sendEncryptedInner({
      kind: 'file',
      id,
      meta: {
        name: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
      },
      dataB64,
      sentAt,
      burnSeconds,
    });

    if (!meta) {
      throw new Error('Keine aktive verschlüsselte P2P-Verbindung.');
    }

    // Also create a local preview/download URL
    const localUrl = URL.createObjectURL(file);

    this.logEvent(
      'AES-GCM',
      `Datei verschlüsselt gesendet: ${file.name}`,
      `${meta.byteSize} B`
    );

    return {
      id,
      sender: 'local',
      senderLabel: this.localAlias,
      kind: 'file',
      text: file.name,
      fileMeta: {
        name: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
      },
      fileUrl: localUrl,
      timestamp: sentAt,
      acked: false,
      ivHex: meta.ivHex,
      ciphertextPreview: meta.ciphertextPreview,
      byteSize: meta.byteSize,
      burnSeconds,
      expiresAt: burnSeconds ? sentAt + burnSeconds * 1000 : undefined,
    };
  }

  public async sendTyping(isTyping: boolean) {
    await this.sendEncryptedInner({ kind: 'typing', isTyping });
  }

  public async sendBurnAll() {
    await this.sendEncryptedInner({ kind: 'burn_all' });
  }

  private startTimers() {
    this.stopTimers();
    this.pingTimer = window.setInterval(async () => {
      if (this.dc?.readyState === 'open') {
        await this.sendEncryptedInner({ kind: 'ping', ts: performance.now() });
      }
    }, 3500);

    this.statsTimer = window.setInterval(() => {
      void this.refreshWebRtcCandidateStats();
    }, 4000);

    // Send initial ping immediately for real RTT
    void this.sendEncryptedInner({ kind: 'ping', ts: performance.now() });
    void this.refreshWebRtcCandidateStats();
  }

  private stopTimers() {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.statsTimer !== null) {
      window.clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
  }

  private async refreshWebRtcCandidateStats() {
    if (!this.pc) return;
    try {
      const report = await this.pc.getStats();
      let activePair: Record<string, unknown> | null = null;
      const candidates = new Map<string, Record<string, unknown>>();

      report.forEach((stat) => {
        if (stat.type === 'local-candidate' || stat.type === 'remote-candidate') {
          candidates.set(stat.id, stat as unknown as Record<string, unknown>);
        }
        if (stat.type === 'candidate-pair' && stat.selected) {
          activePair = stat as unknown as Record<string, unknown>;
        }
      });

      if (activePair) {
        const pair = activePair as Record<string, unknown>;
        const localCand = candidates.get(String(pair.localCandidateId));
        const remoteCand = candidates.get(String(pair.remoteCandidateId));

        if (remoteCand && typeof remoteCand.address === 'string') {
          this.remoteIp = remoteCand.address;
        }
        if (remoteCand && typeof remoteCand.port === 'number') {
          this.remotePort = remoteCand.port;
        }

        this.emitStats(
          String(localCand?.candidateType ?? 'host'),
          String(remoteCand?.candidateType ?? 'srflx')
        );
        return;
      }
    } catch {
      // Ignore stats failure
    }
    this.emitStats();
  }

  private emitStats(localType = 'srflx', remoteType = 'srflx') {
    if (!this.pc || this.dc?.readyState !== 'open') {
      return;
    }
    this.callbacks.onStatsUpdate({
      remoteIp: this.remoteIp || 'Direkt-Peer',
      remotePort: this.remotePort,
      remoteAlias: this.remoteAlias,
      remoteNodeId: this.remoteNodeId,
      localCandidateType: localType,
      remoteCandidateType: remoteType,
      rttMs: this.lastRttMs,
      bytesSent: this.bytesSent,
      bytesReceived: this.bytesReceived,
      messagesEncrypted: this.messagesEncrypted,
      safetyFingerprint: this.safetyFingerprint,
      fingerprintVerified: this.fingerprintVerified,
    });
  }

  public async rotateKeys(): Promise<string> {
    this.localKeys = await generateEcdhKeyBundle();
    this.logEvent('ECDH', 'Lokales P-256 Schlüsselpaar erneuert');
    return 'Schlüsselpaar erneuert';
  }

  public disconnect() {
    this.cleanupConnectionOnly();
    this.callbacks.onPhaseChange('idle');
    this.callbacks.onStatsUpdate(null);
  }

  private cleanupConnectionOnly() {
    this.stopTimers();
    if (this.dc) {
      try {
        this.dc.close();
      } catch {
        // ignore
      }
      this.dc = null;
    }
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // ignore
      }
      this.pc = null;
    }
    this.sharedAesKey = null;
    this.safetyFingerprint = '';
    this.remotePublicRaw = null;
    this.lastRttMs = null;
    this.bytesSent = 0;
    this.bytesReceived = 0;
    this.messagesEncrypted = 0;
    this.fingerprintVerified = false;
  }

  public destroy() {
    this.cleanupConnectionOnly();
    if (this.broadcast) {
      this.broadcast.close();
      this.broadcast = null;
    }
  }
}
