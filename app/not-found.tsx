import Link from "next/link";
import { ArrowLeft, SearchX } from "lucide-react";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center py-20 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
        <SearchX className="h-7 w-7" aria-hidden="true" />
      </div>
      <h1 className="mt-5 text-2xl font-bold text-slate-900">
        Página não encontrada
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        O produto ou comparação que você procurou ainda não está no nosso
        catálogo ou teve o endereço alterado.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>Voltar para a página inicial</span>
      </Link>
    </div>
  );
}
