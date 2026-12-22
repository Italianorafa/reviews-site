"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Cookie } from "lucide-react";

const STORAGE_KEY = "comparatech_cookie_consent_v1";

/**
 * Aviso de cookies LGPD/AdSense posicionado em camada fixa (zero CLS).
 */
export function CookieBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (!saved) {
        setVisible(true);
      }
    } catch {
      // Ignora caso localStorage esteja bloqueado pelo navegador
    }
  }, []);

  const handleChoice = (choice: "accepted" | "essential") => {
    try {
      window.localStorage.setItem(STORAGE_KEY, choice);
    } catch {
      // Ignora erro de escrita em navegação privada restrita
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="Aviso de cookies e privacidade"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-xl backdrop-blur-md sm:p-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <Cookie className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
            Usamos cookies para melhorar sua navegação, medir audiência e exibir
            anúncios relevantes (Google AdSense), conforme a LGPD. Saiba mais em
            nossa{" "}
            <Link
              href="/politica-de-privacidade"
              className="font-semibold text-brand-600 hover:underline"
            >
              Política de Privacidade
            </Link>
            .
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => handleChoice("essential")}
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            Apenas essenciais
          </button>
          <button
            type="button"
            onClick={() => handleChoice("accepted")}
            className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-brand-700"
          >
            Aceitar cookies
          </button>
        </div>
      </div>
    </div>
  );
}
