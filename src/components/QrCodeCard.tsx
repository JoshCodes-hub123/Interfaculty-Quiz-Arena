import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export interface QrCodeCardProps {
  value: string;
  size?: number;
  label?: string;
  className?: string;
}

export const QrCodeCard: React.FC<QrCodeCardProps> = ({
  value,
  size = 200,
  label = 'Scan to join',
  className = '',
}) => {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!value) {
      setDataUrl(null);
      return;
    }

    void QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      color: {
        dark: '#070B1A',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch((err) => {
        console.error('[QuizArena] Failed to generate QR code:', err);
        if (active) setDataUrl(null);
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  return (
    <div
      data-testid="qr-code-card"
      className={[
        'inline-flex flex-col items-center justify-center rounded-2xl bg-white p-3.5 shadow-[var(--shadow-card)]',
        className,
      ].join(' ')}
    >
      {dataUrl ? (
        <img
          src={dataUrl}
          alt={label}
          width={size}
          height={size}
          style={{ width: size, height: size }}
          className="block rounded-lg"
        />
      ) : (
        <div
          style={{ width: size, height: size }}
          className="flex items-center justify-center rounded-lg bg-slate-100 text-xs font-medium text-slate-500"
        >
          Preparing QR...
        </div>
      )}
    </div>
  );
};
