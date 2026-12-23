import Link from "next/link";
import { Scale, Sparkles } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { SITE_NAME } from "@/lib/utils";

const QUICK_NAV = [
  { label: "Smartphones", href: "/categoria/smartphones" },
  { label: "Notebooks", href: "/categoria/notebooks" },
  { label: "Fones", href: "/categoria/fones-de-ouvido" },
  { label: "Monitores", href: "/categoria/monitores" },
  { label: "Smart TVs", href: "/categoria/smart-tvs" },
  { label: "Consoles", href: "/categoria/consoles" },
];

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          className="group flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-slate-900 dark:text-white"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-indigo-500 text-white shadow-sm transition-transform group-hover:scale-105">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="font-display">{SITE_NAME}</span>
        </Link>

        <nav
          aria-label="Navegação principal"
          className="hidden items-center gap-1 lg:flex"
        >
          {QUICK_NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-brand-50 hover:text-brand-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-brand-300"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />

          <Link
            href="/#comparar"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:bg-brand-600 dark:bg-brand-600 dark:hover:bg-brand-500 sm:text-sm"
          >
            <Scale className="h-4 w-4" aria-hidden="true" />
            <span>Comparar</span>
          </Link>
        </div>
      </div>

      {/* Barra rápida de categorias no mobile/tablet */}
      <nav
        aria-label="Categorias rápidas"
        className="no-scrollbar flex items-center gap-2 overflow-x-auto border-t border-slate-100 px-4 py-2 dark:border-slate-800/80 lg:hidden"
      >
        {QUICK_NAV.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 transition-colors hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-brand-500/60 dark:hover:bg-slate-800 dark:hover:text-brand-300"
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
