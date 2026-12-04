import type { ConnectionPhase } from '../types/p2p';

interface P2PTopologySvgProps {
  localIp: string | null;
  targetIp: string;
  phase: ConnectionPhase;
}

export function P2PTopologySvg({
  localIp,
  targetIp,
  phase,
}: P2PTopologySvgProps) {
  const isConnected = phase === 'connected';
  const isActiveHandshake =
    phase === 'gathering' ||
    phase === 'awaiting_answer' ||
    phase === 'connecting';

  const lineStroke = isConnected
    ? '#00FF9D'
    : isActiveHandshake
      ? '#00F0FF'
      : 'rgba(148, 163, 184, 0.25)';

  return (
    <div className="w-full overflow-hidden rounded-xl border border-white/8 bg-[#0A0F1A] px-4 py-5 sm:px-6">
      <svg
        viewBox="0 0 680 120"
        className="h-auto w-full"
        role="img"
        aria-label="Direkte Peer-to-Peer Verbindungstopologie"
      >
        <defs>
          <linearGradient id="p2pBeam" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#00F0FF" />
            <stop offset="50%" stopColor={isConnected ? '#00FF9D' : '#38BDF8'} />
            <stop offset="100%" stopColor={isConnected ? '#00FF9D' : '#00F0FF'} />
          </linearGradient>
        </defs>

        {/* Connection Path */}
        <line
          x1="150"
          y1="54"
          x2="530"
          y2="54"
          stroke={isConnected || isActiveHandshake ? 'url(#p2pBeam)' : lineStroke}
          strokeWidth={isConnected ? '2.5' : '1.75'}
          strokeDasharray={isConnected ? undefined : '6 6'}
        />

        {/* Center Encrypted Tunnel Node */}
        <g transform="translate(340, 54)">
          <rect
            x="-76"
            y="-18"
            width="152"
            height="36"
            rx="8"
            fill="#0D1424"
            stroke={isConnected ? '#00FF9D' : isActiveHandshake ? '#00F0FF' : 'rgba(255,255,255,0.12)'}
            strokeWidth="1.25"
          />
          <text
            x="0"
            y="-2"
            textAnchor="middle"
            fill={isConnected ? '#00FF9D' : isActiveHandshake ? '#67E8F9' : '#94A3B8'}
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="600"
          >
            {isConnected
              ? 'AES-256-GCM AKTIV'
              : isActiveHandshake
                ? 'ICE / ECDH HANDSHAKE'
                : 'KEIN ZENTRALER SERVER'}
          </text>
          <text
            x="0"
            y="11"
            textAnchor="middle"
            fill="#64748B"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
          >
            {isConnected ? 'DTLS · UDP DIREKT' : 'WEBRTC P2P TUNNEL'}
          </text>
        </g>

        {/* Local Peer Node */}
        <g transform="translate(86, 54)">
          <rect
            x="-78"
            y="-34"
            width="156"
            height="68"
            rx="10"
            fill="#101828"
            stroke="rgba(0, 240, 255, 0.35)"
            strokeWidth="1.25"
          />
          <text
            x="0"
            y="-10"
            textAnchor="middle"
            fill="#94A3B8"
            fontSize="10"
            fontFamily="Plus Jakarta Sans, sans-serif"
          >
            Dein Knoten
          </text>
          <text
            x="0"
            y="8"
            textAnchor="middle"
            fill="#E2E8F0"
            fontSize="12"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="600"
          >
            {localIp || 'Ermittle IP…'}
          </text>
          <text
            x="0"
            y="23"
            textAnchor="middle"
            fill="#00F0FF"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
          >
            ECDH P-256
          </text>
        </g>

        {/* Remote Peer Node */}
        <g transform="translate(594, 54)">
          <rect
            x="-78"
            y="-34"
            width="156"
            height="68"
            rx="10"
            fill="#101828"
            stroke={
              isConnected
                ? 'rgba(0, 255, 157, 0.45)'
                : targetIp
                  ? 'rgba(0, 240, 255, 0.3)'
                  : 'rgba(255, 255, 255, 0.1)'
            }
            strokeWidth="1.25"
          />
          <text
            x="0"
            y="-10"
            textAnchor="middle"
            fill="#94A3B8"
            fontSize="10"
            fontFamily="Plus Jakarta Sans, sans-serif"
          >
            Ziel-Peer
          </text>
          <text
            x="0"
            y="8"
            textAnchor="middle"
            fill={targetIp ? '#E2E8F0' : '#64748B'}
            fontSize="12"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="600"
          >
            {targetIp || 'Public IP offen'}
          </text>
          <text
            x="0"
            y="23"
            textAnchor="middle"
            fill={isConnected ? '#00FF9D' : '#64748B'}
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
          >
            {isConnected ? 'DIREKT VERBUNDEN' : 'BEREIT'}
          </text>
        </g>
      </svg>
    </div>
  );
}
