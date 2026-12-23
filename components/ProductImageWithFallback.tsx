"use client";

import { useState, type ReactNode } from "react";

interface ProductImageWithFallbackProps {
  src: string;
  alt: string;
  priority?: boolean;
  priceLabel?: string | null;
  className?: string;
  fallback: ReactNode;
}

/**
 * Renderiza imagem externa leve (sem consumir cota de otimização/storage)
 * com `referrerPolicy="no-referrer"` para evitar bloqueio de hotlink e
 * fallback automático para o visual editorial caso a URL externa falhe.
 */
export function ProductImageWithFallback({
  src,
  alt,
  priority = false,
  priceLabel,
  className = "",
  fallback,
}: ProductImageWithFallbackProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <>{fallback}</>;
  }

  return (
    <div
      data-studio-surface="true"
      className={`relative flex w-full items-center justify-center overflow-hidden bg-gradient-to-br from-white via-slate-50 to-slate-100/80 p-5 ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="max-h-full max-w-full object-contain transition-transform duration-300 group-hover:scale-105"
      />
      {priceLabel ? (
        <span className="absolute bottom-3 right-3 rounded-full border border-slate-200/80 bg-white/95 px-2.5 py-1 text-xs font-bold text-slate-800 shadow-sm backdrop-blur">
          ~{priceLabel}
        </span>
      ) : null}
    </div>
  );
}
