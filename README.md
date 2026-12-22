# ComparaTech — Reviews e Comparações Tech para Iniciantes

Site de reviews e comparações de produtos de tecnologia focado em **compradores iniciantes**, traduzindo fichas técnicas para linguagem simples, com foco em **SEO técnico**, velocidade de carregamento (**ISR**) e monetização via **Google AdSense** e links de afiliados.

## Stack

- **Next.js 15 (App Router)** + TypeScript
- **Tailwind CSS** (mobile-first, focado em leitura)
- **Supabase (PostgreSQL + JSONB)**
- **IA Multi-Modelo 100% Gratuita:** **NVIDIA Build (`meta/llama-3.3-70b-instruct`)** + **Groq com rotação automática multi-modelo** (`openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-20b`, `llama-4`, `llama-3.1-8b-instant` + descoberta automática) e cooldown individual por modelo no rate limit (`429`)
- **Fontes de Produtos Profissionais:** **Open Icecat** (fichas técnicas oficiais e fotos autorizadas por EAN/GTIN ou Marca+SKU), **Importador de Feeds de Afiliados** (CSV/TSV/XML/JSON nos padrões Awin e Lomadee), **extrator por URL** e fallback via IA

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

4. Ingira e atualize produtos via CLI:
   - **Por código EAN/GTIN ou Marca + SKU via Open Icecat** (ficha oficial + foto autorizada pelo fabricante):
     ```bash
     npm run ingest -- --gtin 8806095515984 --category smartphones --affiliate "https://seu-link-afiliado"
     npm run ingest -- --brand Logitech --code 910-006561 --category mouses
     ```
   - **Ativar links de afiliados Amazon Brasil em todos os produtos (0 chamadas de IA):**
     ```bash
     npm run affiliates:sync
     ```
   - **Por Feed de Afiliados (Awin / Lomadee em CSV, XML ou URL direta):**
     ```bash
     # Atualiza preço, estoque e link de afiliado nos produtos existentes (0 chamadas de IA)
     npm run feed:import -- data/affiliate-feed.example.csv --update-offers

     # Importa novos produtos do feed enriquecendo via Open Icecat (EAN/GTIN) + IA
     npm run feed:import -- data/affiliate-feed.example.csv --ingest-new --limit 20
     ```
   - **Por URL de produto ou nome em lote:**
     ```bash
     npm run ingest -- "Samsung Galaxy A55 5G 256GB" --category smartphones
     npm run ingest:batch -- data/catalog-br.json --skip-existing
     ```
   - **Auditoria, reparo e imagens:**
     ```bash
     npm run db:audit
     npm run db:fix
     npm run images:sync
     ```

5. Inicie o servidor local:
   ```bash
   npm run dev
   ```
