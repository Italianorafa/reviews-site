import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import {
  CONTACT_EMAIL,
  SITE_NAME,
  SITE_URL,
  buildCanonicalUrl,
} from "@/lib/utils";

export const metadata: Metadata = {
  title: "Política de Privacidade",
  description: `Saiba como o ${SITE_NAME} trata dados de navegação, cookies do Google AdSense, links de afiliados e seus direitos pela LGPD.`,
  alternates: {
    canonical: buildCanonicalUrl("/politica-de-privacidade"),
  },
};

export default function PoliticaDePrivacidadePage() {
  return (
    <article className="mx-auto max-w-4xl rounded-3xl border border-slate-200/90 bg-white p-8 shadow-card sm:p-10">
      <header className="border-b border-slate-100 pb-6">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>LGPD e Google AdSense</span>
        </span>
        <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          Política de Privacidade
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Última atualização: dezembro de 2026 • Aplicável ao site{" "}
          <strong>{SITE_NAME}</strong> ({SITE_URL})
        </p>
      </header>

      <div className="mt-8 space-y-8 text-sm leading-relaxed text-slate-700">
        <section className="space-y-2.5">
          <h2 className="text-lg font-extrabold text-slate-900">
            1. Compromisso com a sua privacidade
          </h2>
          <p>
            A privacidade dos visitantes do <strong>{SITE_NAME}</strong> é
            levada a sério. Esta Política de Privacidade explica de forma clara
            quais informações técnicas podem ser tratadas durante a navegação,
            como utilizamos cookies de publicidade e análise e quais são os seus
            direitos conforme a{" "}
            <strong>
              Lei Geral de Proteção de Dados Pessoais (LGPD — Lei nº 13.709/2018)
            </strong>
            .
          </p>
          <p>
            O {SITE_NAME} é um portal aberto de análises e comparações de
            produtos de tecnologia. <strong>Não exigimos cadastro</strong>, não
            solicitamos senhas nem dados bancários e não vendemos dados pessoais
            dos visitantes.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-lg font-extrabold text-slate-900">
            2. Dados coletados automaticamente
          </h2>
          <p>
            Como a maioria dos sites, nossos servidores de hospedagem e
            ferramentas de métricas podem registrar dados técnicos anônimos ou
            pseudonimizados para segurança e desempenho, como:
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              Endereço IP aproximado, tipo de navegador, dispositivo e sistema
              operacional;
            </li>
            <li>
              Páginas visitadas, tempo de permanência e origem do acesso
              (mecanismos de busca ou links externos);
            </li>
            <li>
              Preferência de consentimento de cookies salva localmente no seu
              navegador (<code>localStorage</code>).
            </li>
          </ul>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-lg font-extrabold text-slate-900">
            3. Google AdSense e Cookies de Publicidade
          </h2>
          <p>
            Utilizamos (ou poderemos utilizar) o serviço{" "}
            <strong>Google AdSense</strong> para veicular anúncios relevantes e
            manter o site gratuito. Fornecedores terceiros, incluindo o Google,
            utilizam cookies para exibir anúncios com base nas visitas
            anteriores do usuário a este ou a outros websites na internet.
          </p>
          <p>
            Com o uso de cookies de publicidade (como o cookie{" "}
            <strong>DoubleClick / DART</strong>), o Google e seus parceiros
            podem veicular anúncios personalizados conforme o seu histórico de
            navegação.
          </p>
          <p>
            Você pode desativar a publicidade personalizada a qualquer momento
            acessando as{" "}
            <a
              href="https://adssettings.google.com"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-brand-600 hover:underline"
            >
              Configurações de Anúncios do Google
            </a>{" "}
            ou visitando{" "}
            <a
              href="https://www.aboutads.info/choices/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-brand-600 hover:underline"
            >
              www.aboutads.info
            </a>
            . Também é possível bloquear ou apagar cookies diretamente nas
            configurações do seu navegador.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-lg font-extrabold text-slate-900">
            4. Links de Afiliados e Sites de Terceiros
          </h2>
          <p>
            Nossas páginas de produto e comparação podem conter links de
            afiliados para lojas varejistas parceiras (como Amazon Brasil,
            Mercado Livre, KaBuM, Magazine Luiza e redes como Awin ou Lomadee).
            Ao clicar nesses links, você será redirecionado para o site do
            parceiro, que poderá utilizar cookies próprios para identificar a
            origem da indicação e calcular comissões.
          </p>
          <p>
            Não controlamos as práticas de privacidade de sites externos.
            Recomendamos que leia a política de privacidade da loja parceira
            antes de concluir qualquer compra.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-lg font-extrabold text-slate-900">
            5. Seus direitos segundo a LGPD
          </h2>
          <p>
            De acordo com o Art. 18 da LGPD, você tem o direito de solicitar:
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              Confirmação da existência de tratamento de dados pessoais;
            </li>
            <li>
              Acesso, correção ou eliminação de dados eventualmente enviados por
              você via e-mail de contato;
            </li>
            <li>
              Revogação do consentimento de cookies a qualquer momento limpando
              os dados do site no seu navegador.
            </li>
          </ul>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-lg font-extrabold text-slate-900">
            6. Alterações e Contato do Responsável
          </h2>
          <p>
            Esta política pode ser atualizada periodicamente para refletir
            melhorias no site ou mudanças legais. Em caso de dúvidas ou
            solicitações relacionadas à privacidade, entre em contato pelo
            e-mail{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="font-semibold text-brand-600 hover:underline"
            >
              {CONTACT_EMAIL}
            </a>{" "}
            ou acesse nossa{" "}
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
