"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Database,
  Loader2,
  Sparkles,
} from "lucide-react";

interface OnDemandProductDiscoveryProps {
  query: string;
  variant: "empty" | "compact";
}

interface DiscoverApiResponse {
  ok: boolean;
  status?: "existing" | "created";
  source?: "supabase" | "open_icecat" | "ai_with_official_assets";
  product?: {
    slug: string;
    name: string;
    brand: string;
    category: string;
  };
  error?: string;
}

const LOADING_MESSAGES = [
  "Consultando a base oficial de fabricantes (Open Icecat)...",
  "Validando ficha técnica e foto oficial...",
  "Traduzindo especificações para português claro...",
  "Salvando análise no catálogo para acesso instantâneo...",
];

export function OnDemandProductDiscovery({
  query,
  variant,
}: OnDemandProductDiscoveryProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [readyProduct, setReadyProduct] = useState<{
    slug: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    setErrorMessage(null);
    setReadyProduct(null);
    setLoading(false);
    setStepIndex(0);
  }, [query]);

  useEffect(() => {
    if (!loading) return;
    const timer = window.setInterval(() => {
      setStepIndex((prev) =>
        prev < LOADING_MESSAGES.length - 1 ? prev + 1 : prev
      );
    }, 2200);
    return () => window.clearInterval(timer);
  }, [loading]);

  async function handleDiscover() {
    if (loading) return;
    setLoading(true);
    setStepIndex(0);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/products/discover", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query }),
      });

      const payload = (await response.json().catch(() => ({
        ok: false,
        error: "Resposta inesperada do servidor.",
      }))) as DiscoverApiResponse;

      if (!response.ok || !payload.ok || !payload.product) {
        setErrorMessage(
          payload.error ||
            "Não foi possível encontrar este modelo agora. Tente informar marca e modelo exatos."
        );
        setLoading(false);
        return;
      }

      setReadyProduct({
        slug: payload.product.slug,
        name: payload.product.name,
      });
      router.push(`/produto/${payload.product.slug}`);
    } catch {
      setErrorMessage(
        "Erro de conexão ao consultar a base oficial. Tente novamente em instantes."
      );
      setLoading(false);
    }
  }

  if (variant === "compact") {
    return (
      <div className="mt-6 rounded-2xl border border-brand-100 bg-brand-50/60 p-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
              <Database className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900">
                Não era nenhum desses modelos?
              </p>
              <p className="mt-0.5 text-xs text-slate-600">
                Podemos consultar{" "}
                <strong className="text-slate-900">&ldquo;{query}&rdquo;</strong>{" "}
                na base oficial de fabricantes (Open Icecat) e gerar a análise
                traduzida agora mesmo.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDiscover}
            disabled={loading}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Consultando base...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Analisar &ldquo;{query}&rdquo; agora</span>
              </>
            )}
          </button>
        </div>

        {loading ? (
          <p className="mt-3 text-xs font-medium text-brand-700">
            {LOADING_MESSAGES[stepIndex]}
          </p>
        ) : null}

        {readyProduct ? (
          <div className="mt-3 flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <span>Análise pronta! Redirecionando para {readyProduct.name}...</span>
            <Link
              href={`/produto/${readyProduct.slug}`}
              className="inline-flex items-center gap-1 underline"
            >
              Abrir agora
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        ) : null}

        {errorMessage ? (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-card sm:p-10">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
        <Database className="h-6 w-6" aria-hidden="true" />
      </div>

      <h3 className="mt-4 text-lg font-extrabold text-slate-900">
        &ldquo;{query}&rdquo; ainda não está no nosso catálogo
      </h3>

      <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
        Podemos consultar a base oficial de fabricantes (<strong>Open Icecat</strong>)
        ou buscar a ficha técnica e gerar uma análise traduzida agora mesmo. Leva
        cerca de 5 segundos e o produto fica salvo para toda a comunidade.
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={handleDiscover}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Analisando produto...</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Buscar na base oficial e analisar agora</span>
            </>
          )}
        </button>

        <Link
          href="/"
          className="inline-flex items-center rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
        >
          Ver catálogo completo
        </Link>
      </div>

      {loading ? (
        <div className="mx-auto mt-5 max-w-md rounded-xl border border-brand-100 bg-brand-50/70 px-4 py-3 text-xs font-medium text-brand-800">
          {LOADING_MESSAGES[stepIndex]}
        </div>
      ) : null}

      {readyProduct ? (
        <div className="mx-auto mt-5 max-w-md rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          Análise pronta! Redirecionando para{" "}
          <Link
            href={`/produto/${readyProduct.slug}`}
            className="underline hover:text-emerald-950"
          >
            {readyProduct.name}
          </Link>
          ...
        </div>
      ) : null}

      {errorMessage ? (
        <div className="mx-auto mt-5 flex max-w-lg items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-left text-xs font-medium text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <p className="mt-5 text-xs text-slate-400">
        Dica: você também pode digitar o código de barras (EAN/GTIN) do produto
        na barra de busca.
      </p>
    </div>
  );
}
