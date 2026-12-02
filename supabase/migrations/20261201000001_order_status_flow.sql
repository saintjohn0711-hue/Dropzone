-- DropZone order status flow: placed -> accepted -> picked up -> en route -> delivered
-- Safe to run more than once.

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders
  add constraint orders_status_check
  check (status in (
    'draft', 'pending', 'accepted', 'picked_up', 'dispatched',
    'en_route', 'delivered', 'cancelled'
  ));

alter table public.orders add column if not exists driver_id uuid references public.drivers (id) on delete set null;
alter table public.orders add column if not exists accepted_at timestamptz;
alter table public.orders add column if not exists picked_up_at timestamptz;
alter table public.orders add column if not exists en_route_at timestamptz;
alter table public.orders add column if not exists delivered_at timestamptz;

create index if not exists orders_driver_id_idx on public.orders (driver_id);
create index if not exists orders_status_idx on public.orders (status);

create table if not exists public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  status text not null,
  driver_id uuid references public.drivers (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists order_events_order_id_idx on public.order_events (order_id, created_at);

alter table public.order_events enable row level security;
do $$ begin
  create policy "order_events_public_select" on public.order_events for select using (true);
exception when duplicate_object then null;
end $$;
do $$ begin
  create policy "order_events_public_insert" on public.order_events for insert with check (true);
exception when duplicate_object then null;
end $$;

notify pgrst, 'reload schema';
