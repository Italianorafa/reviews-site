import Link from "next/link";
import { ShieldCheck, Sparkles } from "lucide-react";
import { SITE_NAME } from "@/lib/utils";

const FOOTER_CATEGORIES_COL_1 = [
  { label: "Smartphones", href: "/categoria/smartphones" },
  { label: "Notebooks", href: "/categoria/notebooks" },
  { label: "Fones de Ouvido", href: "/categoria/fones-de-ouvido" },
  { label: "Smartwatches", href: "/categoria/smartwatches" },
  { label: "Tablets", href: "/categoria/tablets" },
  { label: "Monitores", href: "/categoria/monitores" },
];

const FOOTER_CATEGORIES_COL_2 = [
  { label: "Smart TVs", href: "/categoria/smart-tvs" },
  { label: "Caixas de Som", href: "/categoria/caixas-de-som" },
  { label: "Teclados", href: "/categoria/teclados" },
  { label: "Mouses", href: "/categoria/mouses" },
  { label: "Consoles", href: "/categoria/consoles" },
  { label: "Câmeras", href: "/categoria/cameras" },
];

const INSTITUTIONAL_LINKS = [
  { label: "Sobre Nós e Metodologia", href: "/sobre" },
  { label: "Contato", href: "/contato" },
  { label: "Política de Privacidade", href: "/politica-de-privacidade" },
  { label: "Termos de Uso", href: "/termos-de-uso" },
];

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-20 border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2 lg:col-span-1">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-base font-extrabold text-slate-900"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-indigo-500 text-white">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="font-display">{SITE_NAME}</span>
            </Link>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Traduzimos fichas técnicas complicadas para português simples para
              você escolher eletrônicos com segurança — sem pagar por recursos
              que não vai usar.
            </p>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Eletrônicos & Trabalho
            </p>
            <ul className="mt-3.5 space-y-2 text-sm text-slate-600">
              {FOOTER_CATEGORIES_COL_1.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="transition-colors hover:text-brand-600"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Entretenimento & Setup
            </p>
            <ul className="mt-3.5 space-y-2 text-sm text-slate-600">
              {FOOTER_CATEGORIES_COL_2.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="transition-colors hover:text-brand-600"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Institucional & Legal
            </p>
            <ul className="mt-3.5 space-y-2 text-sm text-slate-600">
              {INSTITUTIONAL_LINKS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="transition-colors hover:text-brand-600"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>

            <div className="mt-5 rounded-2xl border border-slate-200/80 bg-slate-50 p-3.5">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                <ShieldCheck
                  className="h-4 w-4 text-emerald-600"
                  aria-hidden="true"
                />
                <span>Transparência</span>
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                Como associado da Amazon, o {SITE_NAME} ganha com compras
                qualificadas. Links de parceiros podem gerar comissão sem custo
                extra para você.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-2 border-t border-slate-100 pt-6 text-xs text-slate-400 sm:flex-row">
          <p>© {year} {SITE_NAME}. Todos os direitos reservados.</p>
          <p>Reviews traduzidos e comparações por perfil de uso.</p>
        </div>
      </div>
    </footer>
  );
}
