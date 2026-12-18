import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** QR code with the join link; rendered as an image to stay crisp at any stage scale. */
export function JoinQr({
  url,
  size,
  className = '',
}: {
  url: string;
  size: number;
  className?: string;
}) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(url, {
      margin: 1,
      width: size * 2,
      color: { dark: '#070b33', light: '#f4f3ff' },
    })
      .then((result) => {
        if (active) setDataUrl(result);
      })
      .catch(() => {
        if (active) setDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [url, size]);

  return (
    <div
      className={`shrink-0 rounded-[28px] border-[6px] border-ink bg-chalk p-3 ${className}`}
      style={{ width: size + 36, height: size + 36 }}
    >
      {dataUrl && <img src={dataUrl} alt="QR-код для входа" width={size} height={size} />}
    </div>
  );
}
