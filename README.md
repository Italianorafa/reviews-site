# ComparaTech — Reviews e Comparações Tech para Iniciantes

Site de reviews e comparações de produtos de tecnologia focado em **compradores iniciantes**, traduzindo fichas técnicas para linguagem simples, com foco em **SEO técnico**, velocidade de carregamento (**ISR**) e monetização via **Google AdSense** e links de afiliados.

## Stack

- **Next.js 15 (App Router)** + TypeScript
- **Tailwind CSS** (mobile-first, focado em leitura)
- **Supabase (PostgreSQL + JSONB)**
- **IA Multi-Modelo 100% Gratuita:** **NVIDIA Build (`meta/llama-3.3-70b-instruct`)** + **Groq com rotação automática multi-modelo** (`openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-20b`, `llama-4`, `llama-3.1-8b-instant` + descoberta automática) e cooldown individual por modelo no rate limit (`429`)
- **Script CLI de Ingestão** por **URL de produto** (JSON-LD / OpenGraph / tabelas técnicas), **lote JSON/CSV** e **fallback automático via Gemini**

## Configuração Rápida

1. Instale as dependências:
   ```bash
   npm install
   ```

2. Copie o arquivo de variáveis de ambiente e preencha suas chaves no `.env.local`:
   ```bash
   cp .env.example .env.local
   ```

3. Execute o script SQL [supabase/schema.sql](supabase/schema.sql) no **SQL Editor** do seu projeto Supabase.

4. Ingira seus primeiros produtos via CLI:
   - **Por URL de produto** (site do fabricante ou loja; se a página bloquear ou tiver poucas specs, o Gemini completa automaticamente):
     ```bash
     npm run ingest -- "https://www.samsung.com/br/smartphones/galaxy-a/galaxy-a55-5g/" --category smartphones --affiliate "https://amzn.to/seu-link"
     ```
   - **Pelo nome do produto** (fallback direto via Gemini com busca web):
     ```bash
     npm run ingest -- "Samsung Galaxy A55 5G 256GB" --category smartphones
     ```
   - **Em lote via JSON ou CSV** (use os templates em `data/`):
     ```bash
     npm run ingest:batch -- data/products.example.json
     npm run ingest:batch -- data/products.example.csv
     ```
   - **Sincronizar URLs de imagens (Wikimedia Commons grátis + fallback Serper, ~100 bytes no banco):**
     ```bash
     npm run images:sync
     ```
   - **Pré-gerar comparações para SEO (TTFB instantâneo):**
     ```bash
     npm run comparisons:pregenerate
     ```

5. Inicie o servidor local:
   ```bash
   npm run dev
   ```
