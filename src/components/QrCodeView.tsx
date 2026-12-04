import { useEffect, useRef } from 'react';
import QRCode from 'qrcode';

interface QrCodeViewProps {
  value: string;
  size?: number;
}

export function QrCodeView({ value, size = 168 }: QrCodeViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !value) return;

    QRCode.toCanvas(
      canvas,
      value,
      {
        width: size,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#00F0FF',
          light: '#0B101B',
        },
      },
      () => {
        // Rendered cleanly
      }
    );
  }, [value, size]);

  return (
    <div className="inline-flex items-center justify-center rounded-xl border border-cyan-400/25 bg-[#0B101B] p-2">
      <canvas
        ref={canvasRef}
        width={size}
        height={size}
        aria-label="QR-Code für Direktverbindung"
        className="block rounded-lg"
      />
    </div>
  );
}
