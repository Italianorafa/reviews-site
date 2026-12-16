"use client";

import { useEffect } from "react";

type AdVariant = "leaderboard" | "rectangle" | "in-article" | "sidebar";

interface AdSlotProps {
  slot?: string;
  variant?: AdVariant;
  className?: string;
  label?: string;
}

const VARIANT_CLASSES: Record<AdVariant, string> = {
  leaderboard: "min-h-[100px] sm:min-h-[110px]",
  rectangle: "min-h-[250px]",
  "in-article": "min-h-[280px]",
  sidebar: "min-h-[600px]",
};

const VARIANT_FORMAT: Record<AdVariant, string> = {
  leaderboard: "horizontal",
  rectangle: "rectangle",
  "in-article": "fluid",
  sidebar: "vertical",
};

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

/**
 * Componente reutilizável para blocos do Google AdSense.
 * Reserva altura mínima (min-h) fixa para evitar Cumulative Layout Shift (CLS).
 */
export function AdSlot({
  slot,
  variant = "leaderboard",
  className = "",
  label = "Publicidade",
}: AdSlotProps) {
  const adsenseClient = process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID;
  const isActive = Boolean(adsenseClient && slot);

  useEffect(() => {
    if (!isActive) return;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // Ignora erro caso o script do AdSense ainda não tenha carregado ou bloqueador esteja ativo
    }
  }, [isActive]);

  return (
    <aside
      aria-label={label}
      className={`my-6 w-full overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-center ${VARIANT_CLASSES[variant]} flex flex-col items-center justify-center ${className}`}
    >
      <span className="mb-1 text-[10px] font-medium uppercase tracking-widest text-slate-400">
        {label}
      </span>

      {isActive ? (
        <ins
          className="adsbygoogle block w-full"
          style={{ display: "block" }}
          data-ad-client={adsenseClient}
          data-ad-slot={slot}
          data-ad-format={VARIANT_FORMAT[variant]}
          data-full-width-responsive="true"
        />
      ) : (
        <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
          Espaço reservado para anúncio ({variant})
        </div>
      )}
    </aside>
  );
}
