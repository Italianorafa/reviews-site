-- ============================================================================
-- Schema do Banco de Dados - Site de Reviews e Comparações Tech (Supabase)
-- Execute este arquivo no SQL Editor do painel do Supabase.
-- ============================================================================

-- Extensão para geração de UUIDs
create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. Tabela: products
-- Armazena produtos de tecnologia com ficha bruta e tradução gerada pela IA
-- ----------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  brand text not null,
  category text not null,
  image_url text,
  affiliate_url text,
  in_stock boolean not null default true,
  specs_raw jsonb not null default '{}'::jsonb,
  ai_profile jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Índices para buscas rápidas por slug, categoria, marca e listagem recente
create index if not exists idx_products_category on public.products (category);
create index if not exists idx_products_brand on public.products (brand);
create index if not exists idx_products_updated_at on public.products (updated_at desc);

-- Trigger para manter updated_at sempre atualizado
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
before update on public.products
for each row
execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Tabela: comparisons
-- Regra obrigatória: slug sempre em ordem alfabética ([slugA, slugB].sort().join('-vs-'))
-- ----------------------------------------------------------------------------
create table if not exists public.comparisons (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  product_a_id uuid not null references public.products (id) on delete cascade,
  product_b_id uuid not null references public.products (id) on delete cascade,
  ai_verdict jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint comparisons_distinct_products check (product_a_id <> product_b_id),
  constraint comparisons_slug_format check (slug like '%-vs-%')
);

-- Índices para consultas por produto envolvido e ordenação por data
create index if not exists idx_comparisons_product_a on public.comparisons (product_a_id);
create index if not exists idx_comparisons_product_b on public.comparisons (product_b_id);
create index if not exists idx_comparisons_created_at on public.comparisons (created_at desc);

-- ----------------------------------------------------------------------------
-- Permissões explícitas (GRANT) + Row Level Security (RLS)
-- Leitura pública liberada (SEO/ISR); escrita restrita à Service Role Key
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

grant select on table public.products, public.comparisons to anon, authenticated;
grant all privileges on table public.products, public.comparisons to service_role;

alter table public.products enable row level security;
alter table public.comparisons enable row level security;

drop policy if exists "Leitura pública de produtos" on public.products;
create policy "Leitura pública de produtos"
  on public.products
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Leitura pública de comparações" on public.comparisons;
create policy "Leitura pública de comparações"
  on public.comparisons
  for select
  to anon, authenticated
  using (true);

-- Comentários de documentação nas colunas jsonb
comment on column public.products.specs_raw is
  'Ficha técnica bruta retornada pela API do Mercado Livre (atributos e metadados).';

comment on column public.products.ai_profile is
  'JSON estruturado gerado pela IA: { one_liner, best_for[], avoid_if[], translated_specs[{label, meaning}], real_world_feedback{praised[], complained[]} }.';

comment on column public.comparisons.slug is
  'Slug canônico em ordem alfabética: [slugA, slugB].sort().join("-vs-").';

comment on column public.comparisons.ai_verdict is
  'JSON estruturado gerado pela IA: { quick_decision, winners_by_profile[{profile, winner_slug, reason}], key_differences[] }.';
