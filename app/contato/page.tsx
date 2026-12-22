import type { Metadata } from "next";
import Link from "next/link";
import { Mail, MessageSquare, ShieldAlert, Wrench } from "lucide-react";
import { CONTACT_EMAIL, SITE_NAME, buildCanonicalUrl } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Contato",
  description: `Fale com a equipe do ${SITE_NAME} para sugerir produtos, reportar correções de ficha técnica, parcerias ou solicitações relacionadas à LGPD.`,
  alternates: {
    canonical: buildCanonicalUrl("/contato"),
  },
};

export default function ContatoPage() {
  return (
    <article className="mx-auto max-w-4xl space-y-8">
      <header className="rounded-3xl border border-slate-200/90 bg-white p-8 shadow-card sm:p-10">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">
          <Mail className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Fale Conosco</span>
        </span>

        <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          Entre em contato com o {SITE_NAME}
        </h1>

        <p className="mt-3 text-base leading-relaxed text-slate-600">
          Encontrou alguma especificação desatualizada, quer sugerir um novo
          produto para comparação ou precisa falar sobre privacidade (LGPD) ou
          parcerias? Envie uma mensagem pelo nosso canal oficial.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-4 rounded-2xl border border-brand-200 bg-brand-50/60 p-5">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-sm">
            <Mail className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
              E-mail oficial de atendimento
            </p>
            <a
              href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
                `Contato via ${SITE_NAME}`
              )}`}
              className="mt-0.5 block break-all text-lg font-extrabold text-slate-900 hover:text-brand-700"
            >
              {CONTACT_EMAIL}
            </a>
          </div>
          <a
            href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
              `Contato via ${SITE_NAME}`
            )}`}
            className="inline-flex items-center justify-center rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-brand-700"
          >
            Enviar e-mail
          </a>
        </div>
      </header>

      <section className="grid gap-6 md:grid-cols-3">
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
            <MessageSquare className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-base font-extrabold text-slate-900">
            Sugestão de produtos
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Quer ver um smartphone, notebook ou periférico específico comparado
            aqui? Envie o modelo exato no assunto do e-mail.
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <Wrench className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-base font-extrabold text-slate-900">
            Correções técnicas
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Notou algum dado divergente ou link quebrado? Informe a URL da
            página para atualizarmos rapidamente.
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-base font-extrabold text-slate-900">
            Privacidade e direitos (LGPD)
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Para dúvidas sobre dados, cookies, direitos autorais ou remoção de
            conteúdo, consulte nossa{" "}
            <Link
              href="/politica-de-privacidade"
              className="font-semibold text-brand-600 hover:underline"
            >
              Política de Privacidade
            </Link>{" "}
            e nos escreva com o assunto &ldquo;LGPD&rdquo;.
          </p>
        </div>
      </section>

      <section className="rounded-3xl border border-slate-200/90 bg-slate-50 p-6 text-sm leading-relaxed text-slate-600">
        <strong className="text-slate-900">Importante:</strong> o {SITE_NAME} é
        um portal informativo de análises e comparações —{" "}
        <strong>não vendemos produtos diretamente</strong>. Dúvidas sobre
        entrega, garantia, nota fiscal ou devolução devem ser tratadas
        diretamente com a loja parceira onde a compra foi concluída.
      </section>
    </article>
  );
}
