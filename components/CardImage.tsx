'use client';

import { useEffect, useState } from 'react';

/**
 * Imagem da carta com fallback: algumas artes antigas do TCGdex não têm
 * `low.webp`, só `low.png`. Se nada carregar, mostra um placeholder.
 */
export function CardImage({ src, className }: { src: string | null; className?: string }) {
  const [value, setValue] = useState<string | null>(src);

  useEffect(() => {
    setValue(src);
  }, [src]);

  if (!value) {
    return (
      <div
        className={`flex items-center justify-center overflow-hidden rounded bg-neutral-800 text-neutral-600 ${className ?? ''}`}
        aria-hidden="true"
      >
        <span className="text-base">🃏</span>
      </div>
    );
  }

  return (
    <div className={`overflow-hidden rounded bg-neutral-800 ${className ?? ''}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={value}
        alt=""
        loading="lazy"
        className="h-full w-full object-cover"
        onError={() =>
          setValue((current) =>
            current && current.endsWith('/low.webp')
              ? current.replace(/\/low\.webp$/, '/low.png')
              : null,
          )
        }
      />
    </div>
  );
}
