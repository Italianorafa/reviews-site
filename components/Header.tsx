import Link from "next/link";
import { Scale, Sparkles } from "lucide-react";
import { SITE_NAME } from "@/lib/utils";

const QUICK_NAV = [
  { label: "Smartphones", href: "/categoria/smartphones" },
  { label: "Notebooks", href: "/categoria/notebooks" },
  { label: "Fones", href: "/categoria/fones-de-ouvido" },
  { label: "Smartwatches", href: "/categoria/smartwatches" },
];

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>{SITE_NAME}</span>
        </Link>

        <nav
          aria-label="Navegação principal"
          className="hidden items-center gap-6 md:flex"
        >
          {QUICK_NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-slate-600 transition-colors hover:text-brand-600"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <Link
          href="/#comparar"
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 sm:text-sm"
        >
          <Scale className="h-4 w-4" aria-hidden="true" />
          <span>Comparar</span>
        </Link>
      </div>
    </header>
  );
}
