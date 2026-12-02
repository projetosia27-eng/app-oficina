export const SUPABASE_SETUP_SQL = `-- ============================================================================
-- OficinaPro — Script SQL Completo (Tabelas + RLS + RPC Pública + Storage)
-- Cole e execute este script no SQL Editor do seu projeto Supabase.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Tabela de Perfil da Oficina (tela "Minha oficina")
create table if not exists public.oficinas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  nome text not null default '',
  logo_url text,
  telefone text not null default '',
  email text not null default '',
  endereco text not null default '',
  cnpj_cpf text,
  atualizado_em timestamptz not null default now()
);

-- 2. Tabela de Clientes
create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null,
  telefone text not null default '',
  email text not null default ''
);

-- 3. Tabela de Veículos
create table if not exists public.veiculos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  placa text not null,
  marca text not null default '',
  modelo text not null,
  ano integer not null default 2020,
  km integer not null default 0
);

-- 4. Tabela de Orçamentos (com token público e data de aprovação)
create table if not exists public.orcamentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id) on delete restrict,
  veiculo_id uuid not null references public.veiculos(id) on delete restrict,
  status text not null default 'rascunho' check (status in ('rascunho', 'enviado', 'aprovado', 'recusado', 'aguardando_peca', 'em_manutencao', 'pronto_retirada', 'finalizado')),
  desconto numeric(12, 2) not null default 0,
  validade_dias integer not null default 7,
  observacoes text not null default '',
  token uuid not null default gen_random_uuid() unique,
  aprovado_em timestamptz,
  criado_em timestamptz not null default now()
);

-- Caso a tabela orcamentos já exista sem token/aprovado_em:
alter table public.orcamentos add column if not exists token uuid not null default gen_random_uuid();
alter table public.orcamentos add column if not exists aprovado_em timestamptz;
create unique index if not exists idx_orcamentos_token on public.orcamentos(token);

-- 5. Tabela de Itens do Orçamento
create table if not exists public.orcamento_itens (
  id uuid primary key default gen_random_uuid(),
  orcamento_id uuid not null references public.orcamentos(id) on delete cascade,
  area_do_carro text not null default 'geral',
  defeito text not null default '',
  descricao text not null,
  tipo text not null check (tipo in ('peca', 'mao_de_obra')),
  quantidade numeric(10, 2) not null default 1,
  valor_unitario numeric(12, 2) not null default 0
);

-- 6. Tabela de Fornecedores
create table if not exists public.fornecedores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null,
  telefone text not null default '',
  especialidade text not null default ''
);

-- 7. Tabela de Serviços Padrão
create table if not exists public.servicos_padrao (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null,
  valor numeric(12, 2) not null default 0
);

-- 8. Tabela de Defeitos Personalizados
create table if not exists public.defeitos_personalizados (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  area text not null,
  nome text not null
);

-- Índices
create index if not exists idx_clientes_user on public.clientes(user_id);
create index if not exists idx_veiculos_user_placa on public.veiculos(user_id, placa);
create index if not exists idx_veiculos_cliente on public.veiculos(cliente_id);
create index if not exists idx_orcamentos_user_criado on public.orcamentos(user_id, criado_em desc);
create index if not exists idx_orcamentos_veiculo on public.orcamentos(veiculo_id);
create index if not exists idx_orcamento_itens_orcamento on public.orcamento_itens(orcamento_id);
create index if not exists idx_fornecedores_user on public.fornecedores(user_id);
create index if not exists idx_servicos_padrao_user on public.servicos_padrao(user_id);
create index if not exists idx_defeitos_personalizados_user_area on public.defeitos_personalizados(user_id, area);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================

alter table public.oficinas enable row level security;
alter table public.clientes enable row level security;
alter table public.veiculos enable row level security;
alter table public.orcamentos enable row level security;
alter table public.orcamento_itens enable row level security;
alter table public.fornecedores enable row level security;
alter table public.servicos_padrao enable row level security;
alter table public.defeitos_personalizados enable row level security;

-- Políticas: oficinas
drop policy if exists "oficinas_select_own" on public.oficinas;
create policy "oficinas_select_own" on public.oficinas for select using (auth.uid() = user_id);
drop policy if exists "oficinas_insert_own" on public.oficinas;
create policy "oficinas_insert_own" on public.oficinas for insert with check (auth.uid() = user_id);
drop policy if exists "oficinas_update_own" on public.oficinas;
create policy "oficinas_update_own" on public.oficinas for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "oficinas_delete_own" on public.oficinas;
create policy "oficinas_delete_own" on public.oficinas for delete using (auth.uid() = user_id);

-- Políticas: clientes
drop policy if exists "clientes_select_own" on public.clientes;
create policy "clientes_select_own" on public.clientes for select using (auth.uid() = user_id);
drop policy if exists "clientes_insert_own" on public.clientes;
create policy "clientes_insert_own" on public.clientes for insert with check (auth.uid() = user_id);
drop policy if exists "clientes_update_own" on public.clientes;
create policy "clientes_update_own" on public.clientes for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "clientes_delete_own" on public.clientes;
create policy "clientes_delete_own" on public.clientes for delete using (auth.uid() = user_id);

-- Políticas: veiculos
drop policy if exists "veiculos_select_own" on public.veiculos;
create policy "veiculos_select_own" on public.veiculos for select using (auth.uid() = user_id);
drop policy if exists "veiculos_insert_own" on public.veiculos;
create policy "veiculos_insert_own" on public.veiculos for insert with check (auth.uid() = user_id);
drop policy if exists "veiculos_update_own" on public.veiculos;
create policy "veiculos_update_own" on public.veiculos for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "veiculos_delete_own" on public.veiculos;
create policy "veiculos_delete_own" on public.veiculos for delete using (auth.uid() = user_id);

-- Políticas: orcamentos
drop policy if exists "orcamentos_select_own" on public.orcamentos;
create policy "orcamentos_select_own" on public.orcamentos for select using (auth.uid() = user_id);
drop policy if exists "orcamentos_insert_own" on public.orcamentos;
create policy "orcamentos_insert_own" on public.orcamentos for insert with check (auth.uid() = user_id);
drop policy if exists "orcamentos_update_own" on public.orcamentos;
create policy "orcamentos_update_own" on public.orcamentos for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "orcamentos_delete_own" on public.orcamentos;
create policy "orcamentos_delete_own" on public.orcamentos for delete using (auth.uid() = user_id);

-- Políticas: orcamento_itens
drop policy if exists "orcamento_itens_select_own" on public.orcamento_itens;
create policy "orcamento_itens_select_own" on public.orcamento_itens for select using (
  exists (select 1 from public.orcamentos o where o.id = orcamento_itens.orcamento_id and o.user_id = auth.uid())
);
drop policy if exists "orcamento_itens_insert_own" on public.orcamento_itens;
create policy "orcamento_itens_insert_own" on public.orcamento_itens for insert with check (
  exists (select 1 from public.orcamentos o where o.id = orcamento_itens.orcamento_id and o.user_id = auth.uid())
);
drop policy if exists "orcamento_itens_update_own" on public.orcamento_itens;
create policy "orcamento_itens_update_own" on public.orcamento_itens for update using (
  exists (select 1 from public.orcamentos o where o.id = orcamento_itens.orcamento_id and o.user_id = auth.uid())
) with check (
  exists (select 1 from public.orcamentos o where o.id = orcamento_itens.orcamento_id and o.user_id = auth.uid())
);
drop policy if exists "orcamento_itens_delete_own" on public.orcamento_itens;
create policy "orcamento_itens_delete_own" on public.orcamento_itens for delete using (
  exists (select 1 from public.orcamentos o where o.id = orcamento_itens.orcamento_id and o.user_id = auth.uid())
);

-- Políticas: fornecedores
drop policy if exists "fornecedores_select_own" on public.fornecedores;
create policy "fornecedores_select_own" on public.fornecedores for select using (auth.uid() = user_id);
drop policy if exists "fornecedores_insert_own" on public.fornecedores;
create policy "fornecedores_insert_own" on public.fornecedores for insert with check (auth.uid() = user_id);
drop policy if exists "fornecedores_update_own" on public.fornecedores;
create policy "fornecedores_update_own" on public.fornecedores for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "fornecedores_delete_own" on public.fornecedores;
create policy "fornecedores_delete_own" on public.fornecedores for delete using (auth.uid() = user_id);

-- Políticas: servicos_padrao
drop policy if exists "servicos_padrao_select_own" on public.servicos_padrao;
create policy "servicos_padrao_select_own" on public.servicos_padrao for select using (auth.uid() = user_id);
drop policy if exists "servicos_padrao_insert_own" on public.servicos_padrao;
create policy "servicos_padrao_insert_own" on public.servicos_padrao for insert with check (auth.uid() = user_id);
drop policy if exists "servicos_padrao_update_own" on public.servicos_padrao;
create policy "servicos_padrao_update_own" on public.servicos_padrao for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "servicos_padrao_delete_own" on public.servicos_padrao;
create policy "servicos_padrao_delete_own" on public.servicos_padrao for delete using (auth.uid() = user_id);

-- Políticas: defeitos_personalizados
drop policy if exists "defeitos_personalizados_select_own" on public.defeitos_personalizados;
create policy "defeitos_personalizados_select_own" on public.defeitos_personalizados for select using (auth.uid() = user_id);
drop policy if exists "defeitos_personalizados_insert_own" on public.defeitos_personalizados;
create policy "defeitos_personalizados_insert_own" on public.defeitos_personalizados for insert with check (auth.uid() = user_id);
drop policy if exists "defeitos_personalizados_update_own" on public.defeitos_personalizados;
create policy "defeitos_personalizados_update_own" on public.defeitos_personalizados for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "defeitos_personalizados_delete_own" on public.defeitos_personalizados;
create policy "defeitos_personalizados_delete_own" on public.defeitos_personalizados for delete using (auth.uid() = user_id);

-- ============================================================================
-- FUNÇÕES RPC PÚBLICAS PARA APROVAÇÃO DO CLIENTE (SEM LOGIN)
-- ============================================================================

create or replace function public.orcamento_publico(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_orc public.orcamentos%rowtype;
  v_oficina jsonb;
  v_cliente jsonb;
  v_veiculo jsonb;
  v_itens jsonb;
begin
  select * into v_orc from public.orcamentos where token = p_token;
  if not found then
    return null;
  end if;

  select to_jsonb(ofc) into v_oficina
  from (
    select nome, logo_url, telefone, email, endereco, cnpj_cpf
    from public.oficinas
    where user_id = v_orc.user_id
    limit 1
  ) ofc;

  select to_jsonb(cli) into v_cliente
  from (
    select nome, telefone, email
    from public.clientes
    where id = v_orc.cliente_id
    limit 1
  ) cli;

  select to_jsonb(vei) into v_veiculo
  from (
    select placa, marca, modelo, ano, km
    from public.veiculos
    where id = v_orc.veiculo_id
    limit 1
  ) vei;

  select coalesce(jsonb_agg(to_jsonb(it)), '[]'::jsonb) into v_itens
  from (
    select id, area_do_carro, defeito, descricao, tipo, quantidade, valor_unitario
    from public.orcamento_itens
    where orcamento_id = v_orc.id
  ) it;

  return jsonb_build_object(
    'orcamento', jsonb_build_object(
      'id', v_orc.id,
      'status', v_orc.status,
      'desconto', v_orc.desconto,
      'validade_dias', v_orc.validade_dias,
      'observacoes', v_orc.observacoes,
      'criado_em', v_orc.criado_em,
      'aprovado_em', v_orc.aprovado_em,
      'token', v_orc.token
    ),
    'oficina', v_oficina,
    'cliente', v_cliente,
    'veiculo', v_veiculo,
    'itens', v_itens
  );
end;
$$;

create or replace function public.aprovar_orcamento(p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated integer;
begin
  update public.orcamentos
  set status = 'aprovado',
      aprovado_em = coalesce(aprovado_em, now())
  where token = p_token
    and status in ('rascunho', 'enviado');

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

grant execute on function public.orcamento_publico(uuid) to anon, authenticated;
grant execute on function public.aprovar_orcamento(uuid) to anon, authenticated;

-- ============================================================================
-- STORAGE — Bucket "logos" (limite 1 MB)
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set file_size_limit = 1048576,
      allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

drop policy if exists "logos_public_read" on storage.objects;
create policy "logos_public_read" on storage.objects
  for select using (bucket_id = 'logos');

drop policy if exists "logos_insert_own" on storage.objects;
create policy "logos_insert_own" on storage.objects
  for insert with check (bucket_id = 'logos' and auth.uid()::text = (storage.foldername(name))[1]);

drop policy if exists "logos_update_own" on storage.objects;
create policy "logos_update_own" on storage.objects
  for update using (bucket_id = 'logos' and auth.uid()::text = (storage.foldername(name))[1]);

drop policy if exists "logos_delete_own" on storage.objects;
create policy "logos_delete_own" on storage.objects
  for delete using (bucket_id = 'logos' and auth.uid()::text = (storage.foldername(name))[1]);
`;
