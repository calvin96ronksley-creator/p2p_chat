export type ConnectionPhase =
  | 'idle'
  | 'gathering'
  | 'awaiting_answer'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'error';

export interface IceCandidateSummary {
  id: string;
  type: 'host' | 'srflx' | 'prflx' | 'relay' | 'unknown';
  protocol: 'udp' | 'tcp';
  address: string;
  port: number;
  family: 'IPv4' | 'IPv6';
}

export interface DiscoveredNetworkInfo {
  publicIp: string | null;
  publicPort: number | null;
  localIp: string | null;
  ipv6: string | null;
  natHint: string;
  candidates: IceCandidateSummary[];
  discoveredAt: number;
  stunReachable: boolean;
}

export interface HandshakePacket {
  v: 1;
  kind: 'offer' | 'answer';
  senderNodeId: string;
  senderAlias: string;
  senderPublicIp: string;
  targetPublicIp: string;
  ecdhPublicJwk: JsonWebKey;
  sdp: string;
  candidates: string[];
  createdAt: number;
}

export interface PeerContact {
  id: string;
  alias: string;
  publicIp: string;
  port?: number;
  safetyFingerprint?: string;
  verified: boolean;
  lastConnectedAt: number;
}

export interface ChatFileMeta {
  name: string;
  size: number;
  mimeType: string;
}

export interface ChatMessage {
  id: string;
  sender: 'local' | 'remote' | 'system';
  senderLabel: string;
  kind: 'text' | 'file' | 'system';
  text: string;
  fileMeta?: ChatFileMeta;
  fileUrl?: string;
  timestamp: number;
  acked: boolean;
  ivHex?: string;
  ciphertextPreview?: string;
  byteSize?: number;
  burnSeconds?: number;
  expiresAt?: number;
}

export interface ProtocolEvent {
  id: string;
  timestamp: number;
  layer: 'ICE' | 'WEBRTC' | 'ECDH' | 'AES-GCM' | 'CHANNEL';
  message: string;
  detail?: string;
}

export interface ActivePeerStats {
  remoteIp: string;
  remotePort: number | null;
  remoteAlias: string;
  remoteNodeId: string;
  localCandidateType: string;
  remoteCandidateType: string;
  rttMs: number | null;
  bytesSent: number;
  bytesReceived: number;
  messagesEncrypted: number;
  safetyFingerprint: string;
  fingerprintVerified: boolean;
}
