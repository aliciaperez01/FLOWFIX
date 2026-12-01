-- FLOW · Esquema inicial (docs/DATABASE.md §2, §3 y §6).
-- Enums, 6 tablas, CHECK (RN-02, RN-03), FK ON DELETE RESTRICT (RN-06) e índices.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('admin', 'technician');

create type public.work_order_status as enum (
  'pending', 'assigned', 'in_progress', 'completed', 'cancelled'
);

create type public.work_order_priority as enum ('low', 'medium', 'high', 'urgent');

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete restrict,
  full_name   text not null check (length(trim(full_name)) > 0),
  role        public.user_role not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- clients
-- ---------------------------------------------------------------------------
create table public.clients (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (length(trim(name)) > 0),
  tax_id        text unique,
  contact_name  text,
  email         text,
  phone         text,
  address       text,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- technicians
-- ---------------------------------------------------------------------------
create table public.technicians (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null unique references public.profiles (id) on delete restrict,
  phone       text,
  specialty   text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- work_orders
-- ---------------------------------------------------------------------------
create sequence public.work_order_code_seq;

create table public.work_orders (
  id                uuid primary key default gen_random_uuid(),
  code              text not null unique
                    default ('OT-' || lpad(nextval('public.work_order_code_seq')::text, 6, '0')),
  client_id         uuid not null references public.clients (id) on delete restrict,
  technician_id     uuid references public.technicians (id) on delete restrict,
  title             text not null check (length(trim(title)) > 0),
  description       text,
  priority          public.work_order_priority not null default 'medium',
  status            public.work_order_status not null default 'pending',
  scheduled_start   timestamptz,
  scheduled_end     timestamptz,
  started_at        timestamptz,
  completed_at      timestamptz,
  resolution_notes  text,
  created_by        uuid not null references public.profiles (id) on delete restrict,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  -- RN-03
  constraint work_orders_schedule_order_chk
    check (scheduled_end is null or scheduled_start is null or scheduled_end > scheduled_start),
  constraint work_orders_completed_after_started_chk
    check (completed_at is null or (started_at is not null and completed_at >= started_at)),
  -- RN-02
  constraint work_orders_completed_fields_chk
    check (
      status <> 'completed'
      or (
        technician_id is not null
        and started_at is not null
        and completed_at is not null
        and length(trim(coalesce(resolution_notes, ''))) > 0
      )
    ),
  constraint work_orders_technician_required_chk
    check (status in ('pending', 'cancelled') or technician_id is not null)
);

alter sequence public.work_order_code_seq owned by public.work_orders.code;

-- ---------------------------------------------------------------------------
-- work_order_history (solo inserción)
-- ---------------------------------------------------------------------------
create table public.work_order_history (
  id                  uuid primary key default gen_random_uuid(),
  work_order_id       uuid not null references public.work_orders (id) on delete restrict,
  from_status         public.work_order_status,
  to_status           public.work_order_status not null,
  from_technician_id  uuid references public.technicians (id) on delete restrict,
  to_technician_id    uuid references public.technicians (id) on delete restrict,
  changed_by          uuid not null references public.profiles (id) on delete restrict,
  note                text,
  created_at          timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- activity_logs (solo inserción)
-- ---------------------------------------------------------------------------
create table public.activity_logs (
  id           uuid primary key default gen_random_uuid(),
  actor_id     uuid not null references public.profiles (id) on delete restrict,
  action       text not null
               check (action in ('create', 'update', 'deactivate', 'assign', 'status_change', 'cancel')),
  entity_type  text not null
               check (entity_type in ('client', 'technician', 'work_order', 'profile')),
  entity_id    uuid not null,
  details      jsonb,
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Índices (DATABASE §6)
-- ---------------------------------------------------------------------------
create index work_orders_status_idx on public.work_orders (status);
create index work_orders_technician_schedule_idx on public.work_orders (technician_id, scheduled_start);
create index work_orders_client_idx on public.work_orders (client_id);
create index work_order_history_order_created_idx on public.work_order_history (work_order_id, created_at);
create index activity_logs_entity_idx on public.activity_logs (entity_type, entity_id);
create index activity_logs_created_idx on public.activity_logs (created_at);
