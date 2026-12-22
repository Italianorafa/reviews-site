import type { Metadata } from "next";
import Link from "next/link";
import {
  BookOpen,
  CheckCircle2,
  Scale,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { SITE_NAME, buildCanonicalUrl } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Sobre Nós e Metodologia",
  description: `Conheça a missão do ${SITE_NAME}, nossa metodologia editorial de tradução de fichas técnicas e como mantemos análises independentes.`,
  alternates: {
    canonical: buildCanonicalUrl("/sobre"),
  },
};

export default function SobrePage() {
  return (
    <article className="mx-auto max-w-4xl space-y-10">
      <header className="rounded-3xl border border-slate-200/90 bg-white p-8 shadow-card sm:p-10">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sobre o {SITE_NAME}</span>
        </span>

        <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          Tecnologia explicada para quem quer comprar certo — sem decifrar siglas
        </h1>

        <p className="mt-4 text-base leading-relaxed text-slate-600">
          O <strong>{SITE_NAME}</strong> nasceu com um objetivo simples: ajudar
          compradores brasileiros a escolher smartphones, notebooks, fones,
          monitores, TVs e eletrônicos do dia a dia sem precisar decorar dezenas
          de termos técnicos confusos.
        </p>
      </header>

      <section className="grid gap-6 md:grid-cols-3">
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
            <BookOpen className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-lg font-extrabold text-slate-900">
            Fichas traduzidas
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Em vez de listar siglas soltas como Hz, mAh, IPS ou NVMe, explicamos
            o impacto prático de cada característica na sua rotina real.
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-violet-50 text-violet-600">
            <Scale className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-lg font-extrabold text-slate-900">
            Sem notas inventadas
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Não acreditamos em notas arbitrárias como &ldquo;8,7 vs 8,4&rdquo;.
            Nossas comparações mostram qual modelo vence para cada perfil de uso
            e faixa de orçamento.
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-lg font-extrabold text-slate-900">
            Pontos fracos honestos
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Todo produto tem compromissos. Sempre destacamos a seção
            &ldquo;Evite se&rdquo; e os pontos de atenção mais citados no uso
            contínuo.
          </p>
        </div>
      </section>

      <section className="rounded-3xl border border-slate-200/90 bg-white p-8 shadow-card space-y-5">
        <h2 className="text-2xl font-extrabold text-slate-900">
          Nossa metodologia editorial
        </h2>
        <ul className="space-y-3 text-sm leading-relaxed text-slate-700">
          <li className="flex items-start gap-2.5">
            <CheckCircle2
              className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600"
              aria-hidden="true"
            />
            <span>
              <strong>Dados técnicos verificados:</strong> coletamos
              especificações oficiais de fabricantes, catálogos abertos (como o
              Open Icecat) e fichas técnicas públicas do mercado brasileiro.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <CheckCircle2
              className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600"
              aria-hidden="true"
            />
            <span>
              <strong>Padronização para comparação justa:</strong> comparamos
              métricas objetivas (preço de referência, bateria, tela, RAM,
              armazenamento e recursos) lado a lado com foco em uso real.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <CheckCircle2
              className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600"
              aria-hidden="true"
            />
            <span>
              <strong>Atualização contínua:</strong> revisamos periodicamente
              nossas páginas e aceitamos sugestões ou correções dos leitores
              pela nossa{" "}
              <Link
                href="/contato"
                className="font-semibold text-brand-600 hover:underline"
              >
                página de contato
              </Link>
              .
            </span>
          </li>
        </ul>
      </section>

      <section className="rounded-3xl border border-brand-200/80 bg-brand-50/50 p-8 space-y-3">
        <h2 className="text-xl font-extrabold text-slate-900">
          Como o {SITE_NAME} é mantido (Transparência)
        </h2>
        <p className="text-sm leading-relaxed text-slate-700">
          O acesso ao {SITE_NAME} é 100% gratuito. Para manter os servidores,
          pesquisa e atualizações funcionando, exibimos anúncios via{" "}
          <strong>Google AdSense</strong> e participamos de programas de
          afiliados de lojas parceiras no Brasil. Quando você clica em um link
          de oferta e realiza uma compra, podemos receber uma pequena comissão —{" "}
          <strong>sem nenhum custo adicional para você</strong>.
        </p>
        <p className="text-sm leading-relaxed text-slate-700">
          Nenhuma marca paga para alterar vereditos, esconder pontos negativos
          ou vencer comparações. Leia também nossa{" "}
          <Link
            href="/politica-de-privacidade"
            className="font-semibold text-brand-600 hover:underline"
          >
            Política de Privacidade
          </Link>{" "}
          e nossos{" "}
          <Link
            href="/termos-de-uso"
            className="font-semibold text-brand-600 hover:underline"
          >
            Termos de Uso
          </Link>
          .
        </p>
      </section>
    </article>
  );
}
