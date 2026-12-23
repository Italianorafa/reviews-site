"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search } from "lucide-react";

interface SearchBarProps {
  defaultValue?: string;
  action?: string;
  placeholder?: string;
}

export function SearchBar({
  defaultValue = "",
  action = "/",
  placeholder = "Busque por produto ou marca (ex: Galaxy A55, MacBook Air, JBL Flip 6)...",
}: SearchBarProps) {
  const router = useRouter();
  const [value, setValue] = useState(defaultValue);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setValue(defaultValue);
  }, [defaultValue]);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = value.trim();
    const targetUrl = trimmed
      ? `${action}?q=${encodeURIComponent(trimmed)}#resultados-busca`
      : action;

    startTransition(() => {
      router.push(targetUrl);
    });
  }

  return (
    <form
      action={action}
      method="GET"
      role="search"
      onSubmit={handleSubmit}
      className="flex w-full items-center gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-card transition-all focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-500/15 dark:border-slate-700 dark:bg-slate-900/95"
    >
      <label htmlFor="site-search" className="sr-only">
        Buscar produtos
      </label>
      <Search
        className="ml-3 h-5 w-5 shrink-0 text-slate-400"
        aria-hidden="true"
      />
      <input
        id="site-search"
        name="q"
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        className="w-full bg-transparent px-1 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-400 sm:text-base"
      />
      <button
        type="submit"
        disabled={isPending}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:opacity-75"
      >
        {isPending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Buscando...</span>
          </>
        ) : (
          "Buscar"
        )}
      </button>
    </form>
  );
}
