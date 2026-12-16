# DecidaTech — Reviews e Comparações Tech para Iniciantes

Site de reviews e comparações de produtos de tecnologia focado em **compradores iniciantes**, traduzindo fichas técnicas para linguagem simples, com foco em **SEO técnico**, velocidade de carregamento (**ISR**) e monetização via **Google AdSense** e links de afiliados.

## Stack

- **Next.js 15 (App Router)** + TypeScript
- **Tailwind CSS** (mobile-first, focado em leitura)
- **Supabase (PostgreSQL + JSONB)**
- **Google Gemini API (`@google/genai`)** com Structured Outputs
- **Script CLI de Ingestão** consumindo a API pública do Mercado Livre

## Configuração Rápida

1. Instale as dependências:
   ```bash
   npm install
   ```

2. Copie o arquivo de variáveis de ambiente e preencha suas chaves:
   ```bash
   cp .env.example .env.local
   ```

3. Execute o script SQL [supabase/schema.sql](supabase/schema.sql) no **SQL Editor** do seu projeto Supabase.

4. Ingira seus primeiros produtos via CLI:
   ```bash
   npm run ingest -- "Samsung Galaxy A55 256GB" --category smartphones
   npm run ingest -- MLB36977199
   ```

5. Inicie o servidor local:
   ```bash
   npm run dev
   ```
