import { useEffect, useRef } from 'react';
import QRCode from 'qrcode';

interface QrCodeViewProps {
  value: string;
  size?: number;
  caption?: string;
}

export function QrCodeView({ value, size = 208, caption }: QrCodeViewProps) {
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
        errorCorrectionLevel: 'L',
        color: {
          dark: '#06090F',
          light: '#FFFFFF',
        },
      },
      () => {
        // Rendered cleanly
      }
    );
  }, [value, size]);

  return (
    <div className="inline-flex flex-col items-center gap-2 rounded-xl border border-cyan-400/35 bg-[#0A101D] p-3 neon-glow-cyan">
      <div className="overflow-hidden rounded-lg bg-white p-1.5">
        <canvas
          ref={canvasRef}
          width={size}
          height={size}
          aria-label="QR-Code für Smartphone-Einladung"
          className="block"
        />
      </div>
      {caption && (
        <span className="text-center text-[11px] font-medium text-cyan-200">
          {caption}
        </span>
      )}
    </div>
  );
}
