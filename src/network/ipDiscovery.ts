import type { DiscoveredNetworkInfo, IceCandidateSummary } from '../types/p2p';

export const PUBLIC_STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export function parseCandidateLine(candidateStr: string): IceCandidateSummary | null {
  if (!candidateStr) return null;
  // Format: candidate:foundation component protocol priority ip port typ type ...
  const parts = candidateStr.replace(/^candidate:/, '').trim().split(/\s+/);
  if (parts.length < 8) return null;

  const protocolRaw = parts[2]?.toLowerCase();
  const protocol: 'udp' | 'tcp' = protocolRaw === 'tcp' ? 'tcp' : 'udp';
  const address = parts[4];
  const port = Number.parseInt(parts[5], 10);
  const typIndex = parts.indexOf('typ');
  const rawType = typIndex !== -1 ? parts[typIndex + 1] : 'unknown';

  if (!address || Number.isNaN(port)) return null;

  const type: IceCandidateSummary['type'] =
    rawType === 'host' || rawType === 'srflx' || rawType === 'prflx' || rawType === 'relay'
      ? rawType
      : 'unknown';

  const family: 'IPv4' | 'IPv6' = address.includes(':') ? 'IPv6' : 'IPv4';

  return {
    id: `${type}-${protocol}-${address}-${port}`,
    type,
    protocol,
    address,
    port,
    family,
  };
}

export function isValidIpInput(raw: string): {
  valid: boolean;
  ip: string;
  port: number | null;
  family: 'IPv4' | 'IPv6' | null;
} {
  const input = raw.trim();
  if (!input) return { valid: false, ip: '', port: null, family: null };

  // Check [IPv6]:port
  const bracketMatch = input.match(/^\[([^\]]+)\](?::(\d{1,5}))?$/);
  if (bracketMatch) {
    const ip = bracketMatch[1];
    const port = bracketMatch[2] ? Number.parseInt(bracketMatch[2], 10) : null;
    if (isValidIPv6(ip) && (port === null || (port >= 1 && port <= 65535))) {
      return { valid: true, ip, port, family: 'IPv6' };
    }
    return { valid: false, ip: '', port: null, family: null };
  }

  // Check IPv4 or IPv4:port
  const ipv4PortMatch = input.match(/^(\d{1,3}(?:\.\d{1,3}){3})(?::(\d{1,5}))?$/);
  if (ipv4PortMatch) {
    const ip = ipv4PortMatch[1];
    const port = ipv4PortMatch[2] ? Number.parseInt(ipv4PortMatch[2], 10) : null;
    if (isValidIPv4(ip) && (port === null || (port >= 1 && port <= 65535))) {
      return { valid: true, ip, port, family: 'IPv4' };
    }
    return { valid: false, ip: '', port: null, family: null };
  }

  // Plain IPv6
  if (isValidIPv6(input)) {
    return { valid: true, ip: input, port: null, family: 'IPv6' };
  }

  return { valid: false, ip: '', port: null, family: null };
}

function isValidIPv4(ip: string): boolean {
  const octets = ip.split('.');
  if (octets.length !== 4) return false;
  return octets.every((o) => {
    if (!/^\d{1,3}$/.test(o)) return false;
    const n = Number(o);
    return n >= 0 && n <= 255;
  });
}

function isValidIPv6(ip: string): boolean {
  if (!ip.includes(':')) return false;
  return /^[0-9a-fA-F:]+$/.test(ip) && ip.length >= 2 && ip.length <= 45;
}

/**
 * Discovers the browser's own Public IP (srflx) and LAN/host addresses purely
 * via WebRTC ICE/STUN without any central chat/signaling server.
 */
export async function discoverPublicNetwork(timeoutMs = 2800): Promise<DiscoveredNetworkInfo> {
  const candidatesMap = new Map<string, IceCandidateSummary>();
  const pc = new RTCPeerConnection({ iceServers: PUBLIC_STUN_SERVERS });

  try {
    pc.createDataChannel('stun-probe');

    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      const timer = window.setTimeout(done, timeoutMs);

      pc.onicecandidate = (event) => {
        if (!event.candidate) {
          window.clearTimeout(timer);
          done();
          return;
        }
        const parsed = parseCandidateLine(event.candidate.candidate);
        if (parsed && !parsed.address.endsWith('.local')) {
          candidatesMap.set(parsed.id, parsed);
        } else if (parsed) {
          candidatesMap.set(parsed.id, parsed);
        }
      };

      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') {
          window.clearTimeout(timer);
          done();
        }
      };

      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .catch(() => {
          window.clearTimeout(timer);
          done();
        });
    });
  } finally {
    pc.close();
  }

  const candidates = Array.from(candidatesMap.values());
  const srflxIpv4 = candidates.filter((c) => c.type === 'srflx' && c.family === 'IPv4');
  const srflxAny = candidates.filter((c) => c.type === 'srflx');
  const hostIpv4 = candidates.find(
    (c) => c.type === 'host' && c.family === 'IPv4' && !c.address.endsWith('.local')
  );
  const hostIpv6 = candidates.find((c) => c.family === 'IPv6');

  const primarySrflx = srflxIpv4[0] ?? srflxAny[0] ?? null;
  const uniqueMappedPorts = new Set(srflxIpv4.map((c) => `${c.address}:${c.port}`));

  let natHint = 'Direkt / Offen';
  if (!primarySrflx) {
    natHint = 'STUN blockiert oder mDNS-Schutz aktiv';
  } else if (uniqueMappedPorts.size > 1) {
    natHint = 'Symmetrisches NAT (Token-Handshake empfohlen)';
  } else {
    natHint = 'Cone-NAT (Direkt-ICE bereit)';
  }

  return {
    publicIp: primarySrflx?.address ?? null,
    publicPort: primarySrflx?.port ?? null,
    localIp: hostIpv4?.address ?? null,
    ipv6: hostIpv6?.address ?? null,
    natHint,
    candidates,
    discoveredAt: Date.now(),
    stunReachable: Boolean(primarySrflx),
  };
}
