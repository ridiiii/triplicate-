/** Idempotent: runs on every cold start under an advisory lock. Money is stored as integer minor units, percents as basis points. */
export const schema = /* sql */ `
create table if not exists accounts (
  id text primary key,
  email text not null unique,
  password_hash text not null,
  business_name text not null,
  contact_line text not null default '',
  currency text not null default 'INR',
  tax_label text not null default 'GST',
  tax_bps integer not null default 1800,
  deposit_bps integer not null default 5000,
  valid_days integer not null default 14,
  terms text not null default '',
  next_quote_number integer not null default 1,
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  token_hash text primary key,
  account_id text not null references accounts(id) on delete cascade,
  expires_at timestamptz not null
);

create table if not exists rates (
  id text primary key,
  account_id text not null references accounts(id) on delete cascade,
  name text not null,
  description text not null default '',
  unit text not null default '',
  unit_price_minor bigint not null,
  created_at timestamptz not null default now()
);
create index if not exists rates_account on rates(account_id);

create table if not exists quotes (
  id text primary key,
  account_id text not null references accounts(id) on delete cascade,
  number integer not null,
  title text not null,
  client_name text not null default '',
  client_company text not null default '',
  client_email text not null default '',
  status text not null default 'draft' check (status in ('draft','sent','signed','declined')),
  currency text not null,
  intro text not null default '',
  terms text not null default '',
  valid_until text not null,
  discount_bps integer not null default 0,
  tax_label text not null default '',
  tax_bps integer not null default 0,
  deposit_bps integer not null default 0,
  total_minor bigint not null default 0,
  version integer not null default 1,
  link_token text not null unique,
  created_by text not null check (created_by in ('claude','owner')),
  is_sample boolean not null default false,
  view_count integer not null default 0,
  last_viewed_at timestamptz,
  sent_at timestamptz,
  closed_at timestamptz,
  decline_reason text not null default '',
  signature_name text,
  signature_ip text,
  signature_agent text,
  signed_document text,
  signed_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, number)
);
create index if not exists quotes_account_updated on quotes(account_id, updated_at desc);

create table if not exists quote_items (
  id text primary key,
  quote_id text not null references quotes(id) on delete cascade,
  position integer not null,
  name text not null,
  description text not null default '',
  quantity_hundredths bigint not null,
  unit text not null default '',
  unit_price_minor bigint not null,
  optional boolean not null default false,
  selected boolean not null default false
);
create index if not exists quote_items_quote on quote_items(quote_id, position);

create table if not exists quote_messages (
  id text primary key,
  quote_id text not null references quotes(id) on delete cascade,
  author text not null check (author in ('client','owner')),
  body text not null,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists quote_messages_quote on quote_messages(quote_id, created_at);

create table if not exists quote_events (
  id text primary key,
  quote_id text not null references quotes(id) on delete cascade,
  type text not null,
  actor text not null,
  detail text not null default '',
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists quote_events_quote on quote_events(quote_id, created_at);

create table if not exists oauth_clients (
  id text primary key,
  name text not null,
  redirect_uris jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists oauth_codes (
  code_hash text primary key,
  client_id text not null references oauth_clients(id) on delete cascade,
  account_id text not null references accounts(id) on delete cascade,
  redirect_uri text not null,
  code_challenge text not null,
  expires_at timestamptz not null
);

create table if not exists oauth_grants (
  id text primary key,
  client_id text not null references oauth_clients(id) on delete cascade,
  account_id text not null references accounts(id) on delete cascade,
  access_hash text not null unique,
  access_expires_at timestamptz not null,
  refresh_hash text not null unique,
  refresh_expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists oauth_grants_account on oauth_grants(account_id);

create table if not exists rate_limits (
  bucket text primary key,
  hits integer not null,
  resets_at timestamptz not null
);
`
