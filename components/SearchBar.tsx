import { Search } from "lucide-react";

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
  return (
    <form
      action={action}
      method="GET"
      role="search"
      className="flex w-full items-center gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-card transition-all focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-500/15"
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
        defaultValue={defaultValue}
        placeholder={placeholder}
        className="w-full bg-transparent px-1 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none sm:text-base"
      />
      <button
        type="submit"
        className="shrink-0 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700"
      >
        Buscar
      </button>
    </form>
  );
}
