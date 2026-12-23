"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Database,
  HelpCircle,
  Loader2,
  Sparkles,
} from "lucide-react";

interface OnDemandProductDiscoveryProps {
  query: string;
  variant: "empty" | "compact";
}

interface DiscoverApiResponse {
  ok: boolean;
  needsDisambiguation?: boolean;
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

interface SuggestedModelItem {
  name: string;
  brand: string;
  category: string;
  shortHint: string;
  existingSlug: string | null;
}

interface SuggestApiResponse {
  ok: boolean;
  suggestions?: SuggestedModelItem[];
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
  const [loadingTarget, setLoadingTarget] = useState<string | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [disambiguationHint, setDisambiguationHint] = useState<string | null>(
    null
  );
  const [suggestions, setSuggestions] = useState<SuggestedModelItem[]>([]);
  const [readyProduct, setReadyProduct] = useState<{
    slug: string;
    name: string;
  } | null>(null);

  const isBusy = Boolean(loadingTarget) || suggesting;

  useEffect(() => {
    setErrorMessage(null);
    setDisambiguationHint(null);
    setSuggestions([]);
    setReadyProduct(null);
    setLoadingTarget(null);
    setSuggesting(false);
    setStepIndex(0);
  }, [query]);

  useEffect(() => {
    if (!loadingTarget) return;
    const timer = window.setInterval(() => {
      setStepIndex((prev) =>
        prev < LOADING_MESSAGES.length - 1 ? prev + 1 : prev
      );
    }, 2200);
    return () => window.clearInterval(timer);
  }, [loadingTarget]);

  async function fetchSuggestions(customNotice?: string) {
    if (suggesting || loadingTarget) return;
    setSuggesting(true);
    setErrorMessage(null);
    setDisambiguationHint(customNotice ?? null);

    try {
      const response = await fetch("/api/products/suggest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query }),
      });

      const payload = (await response.json().catch(() => ({
        ok: false,
        error: "Resposta inesperada ao buscar sugestões.",
      }))) as SuggestApiResponse;

      if (!response.ok || !payload.ok || !payload.suggestions?.length) {
        setErrorMessage(
          payload.error ||
            "Não encontramos sugestões específicas para esse termo. Tente incluir a marca ou o tipo de produto."
        );
        setSuggesting(false);
        return;
      }

      setSuggestions(payload.suggestions);
      setSuggesting(false);
    } catch {
      setErrorMessage(
        "Erro de conexão ao sugerir modelos. Tente novamente em instantes."
      );
      setSuggesting(false);
    }
  }

  async function runDiscovery(targetQuery: string) {
    if (loadingTarget || suggesting) return;
    setLoadingTarget(targetQuery);
    setStepIndex(0);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/products/discover", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query: targetQuery }),
      });

      const payload = (await response.json().catch(() => ({
        ok: false,
        error: "Resposta inesperada do servidor.",
      }))) as DiscoverApiResponse;

      // Desvio automático: se o nome estiver incompleto/genérico, abre o seletor de modelos reais
      if (!response.ok && payload.needsDisambiguation && targetQuery === query) {
        setLoadingTarget(null);
        await fetchSuggestions(
          "Nome incompleto ou amplo demais — escolha abaixo qual modelo exato você procura:"
        );
        return;
      }

      if (!response.ok || !payload.ok || !payload.product) {
        setErrorMessage(
          payload.error ||
            "Não foi possível encontrar este modelo agora. Use a opção de sugestões abaixo para escolher o modelo exato."
        );
        setLoadingTarget(null);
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
      setLoadingTarget(null);
    }
  }

  function handleSelectSuggestion(item: SuggestedModelItem) {
    if (isBusy) return;
    if (item.existingSlug) {
      setReadyProduct({ slug: item.existingSlug, name: item.name });
      router.push(`/produto/${item.existingSlug}`);
      return;
    }
    void runDiscovery(item.name);
  }

  const suggestionsListUi =
    suggestions.length > 0 ? (
      <div className="mt-5 rounded-2xl border border-brand-100 bg-slate-50/90 p-4 text-left sm:p-5">
        <p className="text-sm font-bold text-slate-900">
          {disambiguationHint || "Qual destes modelos você está procurando?"}
        </p>
        <p className="mt-0.5 text-xs text-slate-500">
          Clique no modelo certo para abrir ou gerar a análise completa com
          ficha técnica oficial.
        </p>

        <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
          {suggestions.map((item) => {
            const isThisLoading = loadingTarget === item.name;
            return (
              <button
                key={item.name}
                type="button"
                onClick={() => handleSelectSuggestion(item)}
                disabled={isBusy}
                className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-70"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                      {item.brand}
                    </span>
                    {item.existingSlug ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                        <CheckCircle2
                          className="h-3 w-3"
                          aria-hidden="true"
                        />
                        Já no catálogo
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700">
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        Analisar agora
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-sm font-bold text-slate-900 group-hover:text-brand-700">
                    {item.name}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {item.shortHint}
                  </p>
                </div>

                <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-600">
                  {isThisLoading ? (
                    <>
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Gerando análise...</span>
                    </>
                  ) : (
                    <>
                      <span>
                        {item.existingSlug
                          ? "Abrir análise pronta"
                          : "Escolher este modelo"}
                      </span>
                      <ArrowRight
                        className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    ) : null;

  if (variant === "compact") {
    return (
      <div className="mt-6 rounded-2xl border border-brand-100 bg-brand-50/60 p-5">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
              <Database className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900">
                Não era nenhum desses modelos?
              </p>
              <p className="mt-0.5 text-xs text-slate-600">
                Consulte{" "}
                <strong className="text-slate-900">&ldquo;{query}&rdquo;</strong>{" "}
                na base oficial ou peça sugestões caso não saiba o nome completo.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void runDiscovery(query)}
              disabled={isBusy}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {loadingTarget === query ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Consultando base...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>Analisar &ldquo;{query}&rdquo;</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void fetchSuggestions()}
              disabled={isBusy}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-brand-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {suggesting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Buscando sugestões...</span>
                </>
              ) : (
                <>
                  <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Não sei o nome completo</span>
                </>
              )}
            </button>
          </div>
        </div>

        {loadingTarget ? (
          <p className="mt-3 text-xs font-medium text-brand-700">
            {LOADING_MESSAGES[stepIndex]}
          </p>
        ) : null}

        {readyProduct ? (
          <div className="mt-3 flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <span>
              Análise pronta! Redirecionando para {readyProduct.name}...
            </span>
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
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </p>
        ) : null}

        {suggestionsListUi}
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
        Podemos consultar a base oficial de fabricantes (
        <strong>Open Icecat</strong>) e gerar a análise traduzida agora mesmo —
        ou, se você não souber o nome exato do modelo, sugerimos as opções reais
        para você escolher em 1 clique.
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => void runDiscovery(query)}
          disabled={isBusy}
          className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {loadingTarget === query ? (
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

        <button
          type="button"
          onClick={() => void fetchSuggestions()}
          disabled={isBusy}
          className="inline-flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50/70 px-4 py-3 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-100 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {suggesting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Buscando sugestões...</span>
            </>
          ) : (
            <>
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              <span>Não sei o nome completo — ver sugestões</span>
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

      {loadingTarget ? (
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

      {suggestionsListUi}
    </div>
  );
}
