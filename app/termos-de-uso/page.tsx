import type { Metadata } from "next";
import Link from "next/link";
import { FileText } from "lucide-react";
import { CONTACT_EMAIL, SITE_NAME, buildCanonicalUrl } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Termos de Uso",
  description: `Condições de uso do portal ${SITE_NAME}, responsabilidade sobre informações técnicas, preços de referência e links externos.`,
  alternates: {
    canonical: buildCanonicalUrl("/termos-de-uso"),
  },
};

export default function TermosDeUsoPage() {
  return (
    <article className="mx-auto max-w-4xl rounded-3xl border border-slate-200/90 bg-white p-8 shadow-card sm:p-10">
      <header className="border-b border-slate-100 pb-6">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">
          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Condições de Uso</span>
        </span>
        <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          Termos de Uso
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Última atualização: dezembro de 2026 • {SITE_NAME}
        </p>
      </header>

      <div className="mt-8 space-y-8 text-sm leading-relaxed text-slate-700">
        <section className="space-y-2.5">
          <h2 className="text-lg font-extrabold text-slate-900">
            1. Aceitação dos Termos
          </h2>
          <p>
            Ao acessar e utilizar o site <strong>{SITE_NAME}</strong>, você
            concorda com estes Termos de Uso e com a nossa{" "}
            <Link
              href="/politica-de-privacidade"
              className="font-semibold text-brand-600 hover:underline"
            >
              Política de Privacidade
            </Link>
            . Caso não concorde com algum item, recomendamos interromper o uso do
            site.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-lg font-extrabold text-slate-900">
            2. Caráter Informativo das Análises e Comparações
          </h2>
          <p>
            Todo o conteúdo publicado no {SITE_NAME} — incluindo fichas técnicas
            traduzidas, resumos, prós, contras e vereditos por perfil de uso —
            tem caráter estritamente <strong>informativo e educacional</strong>{" "}
            para auxiliar na pesquisa de compra.
          </p>
          <p>
            Embora nos esforcemos para manter especificações e faixas de preço
            atualizadas, fabricantes e varejistas podem alterar configurações de
            hardware, acessórios inclusos na caixa ou versões regionais sem
            aviso prévio. Sempre confirme as especificações finais na página da
            loja antes de concluir sua compra.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-lg font-extrabold text-slate-900">
            3. Preços, Estoque e Compras em Lojas Parceiras
          </h2>
          <p>
            O {SITE_NAME} <strong>não é uma loja virtual</strong> e não realiza
            vendas, cobranças, entregas ou assistência técnica. Os valores
            exibidos são apenas referências médias e podem variar a qualquer
            instante na loja de destino.
          </p>
          <p>
            Qualquer transação comercial realizada por meio de links de
            afiliados ocorre exclusivamente entre você e o varejista parceiro,
            que é o único responsável por preço final, frete, nota fiscal,
            garantia e trocas.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-lg font-extrabold text-slate-900">
            4. Propriedade Intelectual e Marcas
          </h2>
          <p>
            Os textos originais, traduções de fichas técnicas, organização
            editorial e layout do {SITE_NAME} são protegidos por direitos
            autorais. É proibida a reprodução integral automatizada do conteúdo
            para fins comerciais sem autorização prévia.
          </p>
          <p>
            Nomes de marcas, modelos e logotipos citados (como Samsung, Apple,
            Motorola, Xiaomi, Lenovo, LG, Sony, Logitech, JBL, entre outros)
            pertencem exclusivamente aos seus respectivos proprietários e são
            utilizados aqui apenas para identificação informativa e comparativa.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-lg font-extrabold text-slate-900">
            5. Legislação Aplicável e Contato
          </h2>
          <p>
            Estes Termos são regidos pelas leis da República Federativa do
            Brasil. Dúvidas, sugestões ou solicitações de correção podem ser
            enviadas para{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="font-semibold text-brand-600 hover:underline"
            >
              {CONTACT_EMAIL}
            </a>{" "}
            ou pela{" "}
            <Link
              href="/contato"
              className="font-semibold text-brand-600 hover:underline"
            >
              página de contato
            </Link>
            .
          </p>
        </section>
      </div>
    </article>
  );
}
