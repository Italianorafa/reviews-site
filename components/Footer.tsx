import Link from "next/link";
import { SITE_NAME } from "@/lib/utils";

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-16 border-t border-slate-200 bg-slate-50">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <p className="text-base font-bold text-slate-900">{SITE_NAME}</p>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Traduzimos fichas técnicas complicadas para português simples para
              você escolher eletrônicos com segurança, sem pagar por recursos
              que não vai usar.
            </p>
          </div>

          <div>
            <p className="text-sm font-semibold text-slate-900">
              Categorias populares
            </p>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li>
                <Link
                  href="/categoria/smartphones"
                  className="hover:text-brand-600"
                >
                  Smartphones
                </Link>
              </li>
              <li>
                <Link
                  href="/categoria/notebooks"
                  className="hover:text-brand-600"
                >
                  Notebooks
                </Link>
              </li>
              <li>
                <Link
                  href="/categoria/fones-de-ouvido"
                  className="hover:text-brand-600"
                >
                  Fones de Ouvido
                </Link>
              </li>
              <li>
                <Link
                  href="/categoria/smartwatches"
                  className="hover:text-brand-600"
                >
                  Smartwatches
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-sm font-semibold text-slate-900">
              Transparência e Afiliados
            </p>
            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              Este site pode receber uma pequena comissão quando você compra por
              meio de links de afiliados parceiros, sem nenhum custo extra para
              você. Isso mantém nossas análises gratuitas e independentes.
            </p>
          </div>
        </div>

        <div className="mt-8 border-t border-slate-200 pt-6 text-center text-xs text-slate-500">
          © {year} {SITE_NAME}. Todos os direitos reservados.
        </div>
      </div>
    </footer>
  );
}
