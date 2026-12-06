import React, { useEffect, useState } from 'react';
import { Pill } from 'lucide-react';

interface ItemThumbnailProps {
  src?: string;
  alt: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function isSafeImageSrc(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/src/assets/images/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const ItemThumbnail: React.FC<ItemThumbnailProps> = ({
  src,
  alt,
  size = 'sm',
  className = '',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const sizeClass =
    size === 'lg'
      ? 'w-16 h-16 rounded-lg'
      : size === 'md'
      ? 'w-12 h-12 rounded-lg'
      : 'w-10 h-10 rounded-md';

  const validSrc = isSafeImageSrc(src) ? src : undefined;

  if (!validSrc || failed) {
    return (
      <div
        className={`${sizeClass} bg-slate-100 border border-slate-200 flex items-center justify-center text-teal-700 shrink-0 ${className}`}
        aria-label={alt}
      >
        <Pill className={size === 'lg' ? 'w-6 h-6' : 'w-4 h-4'} />
      </div>
    );
  }

  return (
    <img
      src={validSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} object-cover border border-slate-200 bg-white shrink-0 ${className}`}
    />
  );
};
