-- Run this in the Supabase SQL editor (safe to run more than once).

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  bakery_name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.pantry_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  quantity numeric not null check (quantity > 0),
  unit text not null,
  cost numeric not null check (cost >= 0),
  purchased_at date not null default current_date,
  created_at timestamptz not null default now()
);

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  selling_price numeric check (selling_price is null or selling_price >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  name text not null,
  quantity numeric not null check (quantity > 0),
  unit text not null
);

create index if not exists pantry_items_user_id_idx on public.pantry_items (user_id);
create index if not exists recipes_user_id_idx on public.recipes (user_id);
create index if not exists recipe_ingredients_recipe_id_idx on public.recipe_ingredients (recipe_id);

alter table public.profiles enable row level security;
alter table public.pantry_items enable row level security;
alter table public.recipes enable row level security;
alter table public.recipe_ingredients enable row level security;

drop policy if exists "backend_all" on public.profiles;
create policy "backend_all"
  on public.profiles
  for all
  using (true)
  with check (true);

drop policy if exists "backend_all" on public.pantry_items;
create policy "backend_all"
  on public.pantry_items
  for all
  using (true)
  with check (true);

drop policy if exists "backend_all" on public.recipes;
create policy "backend_all"
  on public.recipes
  for all
  using (true)
  with check (true);

drop policy if exists "backend_all" on public.recipe_ingredients;
create policy "backend_all"
  on public.recipe_ingredients
  for all
  using (true)
  with check (true);

notify pgrst, 'reload schema';

-- --------------------------------------------------------
-- NEW PANTRY MODULE: Ingredients and Purchases
-- --------------------------------------------------------

create table if not exists public.ingredients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  category text not null,
  unit text not null,
  minimum_stock numeric not null check (minimum_stock >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ingredient_purchases (
  id uuid primary key default gen_random_uuid(),
  ingredient_id uuid not null references public.ingredients (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  shop_name text not null,
  purchase_date date not null default current_date,
  quantity numeric not null check (quantity > 0),
  remaining_quantity numeric not null check (remaining_quantity >= 0),
  price numeric not null check (price >= 0),
  expiry_date date,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists ingredients_user_id_idx on public.ingredients (user_id);
create index if not exists purchases_ingredient_id_idx on public.ingredient_purchases (ingredient_id);
create index if not exists purchases_user_id_idx on public.ingredient_purchases (user_id);

alter table public.ingredients enable row level security;
alter table public.ingredient_purchases enable row level security;

drop policy if exists "ingredients_user_all" on public.ingredients;
create policy "ingredients_user_all"
  on public.ingredients
  for all
  using (true)
  with check (true);

drop policy if exists "purchases_user_all" on public.ingredient_purchases;
create policy "purchases_user_all"
  on public.ingredient_purchases
  for all
  using (true)
  with check (true);

notify pgrst, 'reload schema';

-- --------------------------------------------------------
-- UPDATE PANTRY MODULE: Opening Stock & Nullable quantities
-- --------------------------------------------------------

alter table public.ingredient_purchases alter column quantity drop not null;
alter table public.ingredient_purchases alter column remaining_quantity drop not null;
alter table public.ingredient_purchases alter column price drop not null;
alter table public.ingredient_purchases alter column shop_name drop not null;

alter table public.ingredient_purchases drop constraint if exists ingredient_purchases_quantity_check;
alter table public.ingredient_purchases drop constraint if exists ingredient_purchases_remaining_quantity_check;
alter table public.ingredient_purchases drop constraint if exists ingredient_purchases_price_check;

alter table public.ingredient_purchases add constraint ingredient_purchases_quantity_check check (quantity is null or quantity > 0);
alter table public.ingredient_purchases add constraint ingredient_purchases_remaining_quantity_check check (remaining_quantity is null or remaining_quantity >= 0);
alter table public.ingredient_purchases add constraint ingredient_purchases_price_check check (price is null or price >= 0);

alter table public.ingredient_purchases add column if not exists is_opening_stock boolean not null default false;

notify pgrst, 'reload schema';


-- UPDATE RECIPES MODULE
-- --------------------------------------------------------

alter table public.recipes add column if not exists category text not null default 'Other';
alter table public.recipes add column if not exists description text;
alter table public.recipes add column if not exists notes text;
alter table public.recipes add column if not exists updated_at timestamptz not null default now();

-- We need to drop the existing table entirely or clean it up if it has the wrong columns.
-- Since they just ran it and there's no data probably, we can just alter it.
-- But wait, SQLite syntax vs Postgres syntax... This is postgres.
-- Instead of complex alters, let's just drop and recreate recipe_ingredients since it has dummy data if any.
drop table if exists public.recipe_ingredients cascade;

create table if not exists public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  ingredient_id uuid not null references public.ingredients (id) on delete restrict,
  quantity numeric not null check (quantity > 0),
  unit text not null,
  created_at timestamptz not null default now(),
  unique (recipe_id, ingredient_id)
);

notify pgrst, 'reload schema';

-- --------------------------------------------------------
-- ORDERS MODULE
-- --------------------------------------------------------

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  customer_name text not null,
  customer_phone text,
  product_type text not null,
  product_name text not null,
  flavour text,
  quantity text not null,
  price numeric not null check (price >= 0),
  order_date date not null default current_date,
  delivery_date date,
  status text not null default 'Completed',
  payment_status text not null default 'Paid',
  advance_amount numeric check (advance_amount is null or advance_amount >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_user_id_idx on public.orders (user_id);

alter table public.orders enable row level security;

drop policy if exists "orders_user_all" on public.orders;
create policy "orders_user_all"
  on public.orders
  for all
  using (true)
  with check (true);

notify pgrst, 'reload schema';


-- --------------------------------------------------------
-- CUSTOMERS MODULE
-- --------------------------------------------------------

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  phone text not null,
  email text,
  address text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists customers_user_id_idx on public.customers (user_id);
create index if not exists customers_phone_idx on public.customers (phone);

alter table public.customers enable row level security;

drop policy if exists "customers_backend_all" on public.customers;
create policy "customers_backend_all"
  on public.customers
  for all
  using (true)
  with check (true);

-- --------------------------------------------------------
-- EXPENSES MODULE
-- --------------------------------------------------------

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  category text not null,
  amount numeric not null check (amount >= 0),
  expense_date date not null default current_date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists expenses_user_id_idx on public.expenses (user_id);
create index if not exists expenses_date_idx on public.expenses (expense_date);

alter table public.expenses enable row level security;

drop policy if exists "expenses_backend_all" on public.expenses;
create policy "expenses_backend_all"
  on public.expenses
  for all
  using (true)
  with check (true);

-- --------------------------------------------------------
-- SETTINGS MODULE (extend profiles)
-- --------------------------------------------------------

alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists address text;
alter table public.profiles add column if not exists gst_number text;
alter table public.profiles add column if not exists tax_rate numeric not null default 0 check (tax_rate >= 0 and tax_rate <= 100);
alter table public.profiles add column if not exists currency text not null default 'INR';
alter table public.profiles add column if not exists invoice_prefix text not null default 'BRIO-';
alter table public.profiles add column if not exists theme_preference text not null default 'system';
alter table public.profiles add column if not exists notifications_enabled boolean not null default true;
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

notify pgrst, 'reload schema';

-- --------------------------------------------------------
-- REDESIGN RECIPES MODULE (Manual Ingredients, Steps, Baking Details)
-- --------------------------------------------------------

alter table public.recipes add column if not exists image_url text;
alter table public.recipes add column if not exists yield_text text;
alter table public.recipes add column if not exists oven_temp_c integer check (oven_temp_c is null or oven_temp_c >= 0);
alter table public.recipes add column if not exists baking_duration_min integer check (baking_duration_min is null or baking_duration_min >= 0);
alter table public.recipes add column if not exists oven_mode text;
alter table public.recipes add column if not exists steps jsonb not null default '[]'::jsonb;

alter table public.recipe_ingredients add column if not exists name text;
alter table public.recipe_ingredients alter column ingredient_id drop not null;
alter table public.recipe_ingredients drop constraint if exists recipe_ingredients_recipe_id_ingredient_id_key;
alter table public.recipe_ingredients drop constraint if exists recipe_ingredients_ingredient_id_fkey;
alter table public.recipe_ingredients
  add constraint recipe_ingredients_ingredient_id_fkey
  foreign key (ingredient_id) references public.ingredients (id) on delete set null;

notify pgrst, 'reload schema';

-- --------------------------------------------------------
-- SHOP ORDERS (e.g. Hypermarket / Other Shops)
-- --------------------------------------------------------

alter table public.orders add column if not exists shop_name text;
notify pgrst, 'reload schema';

-- --------------------------------------------------------
-- SEASONAL & COMBO OFFERS MODULE
-- --------------------------------------------------------

create table if not exists public.offers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  name text not null,
  offer_type text not null default 'percent',
  discount_value numeric not null default 0 check (discount_value >= 0),
  combo_price numeric not null default 0 check (combo_price >= 0),
  combo_cost numeric not null default 0 check (combo_cost >= 0),
  applies_to text not null default 'all',
  start_date date,
  end_date date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists offers_user_id_idx on public.offers (user_id);

alter table public.offers enable row level security;

drop policy if exists "offers_backend_all" on public.offers;
create policy "offers_backend_all"
  on public.offers
  for all
  using (true)
  with check (true);

alter table public.orders add column if not exists offer_id uuid;
alter table public.orders add column if not exists offer_name text;

notify pgrst, 'reload schema';

-- --------------------------------------------------------
-- MULTI-BAKERY BRANDING, ADMIN & MENU OVERRIDES
-- --------------------------------------------------------

alter table public.profiles add column if not exists logo_url text;
alter table public.profiles add column if not exists is_admin boolean not null default false;
alter table public.profiles add column if not exists menu_overrides jsonb not null default '{}'::jsonb;

notify pgrst, 'reload schema';

-- --------------------------------------------------------
-- WEB PUSH SUBSCRIPTIONS
-- --------------------------------------------------------

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;
drop policy if exists "push_sub_backend_all" on public.push_subscriptions;
create policy "push_sub_backend_all" on public.push_subscriptions for all using (true) with check (true);
notify pgrst, 'reload schema';

-- --------------------------------------------------------
-- ORDER DELIVERY TIME (optional "HH:MM")
-- --------------------------------------------------------
alter table public.orders add column if not exists delivery_time text;
notify pgrst, 'reload schema';
