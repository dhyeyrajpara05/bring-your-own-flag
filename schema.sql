create schema if not exists byof;
set search_path to byof;
-- Make byof the default schema for this role so pooled connections (e.g. Neon) need no startup options.
alter role current_user set search_path = byof, public;
create table if not exists creators (
 id uuid primary key, realname text not null, deakin text unique not null, personal text unique not null,
 alias text, avatar text, password text not null, created timestamptz default now(),
 check (personal<>deakin and lower(deakin)=deakin and lower(personal)=personal)
);
create unique index if not exists unique_handle on creators(lower(alias));
create table if not exists tokens (
 digest text primary key, owner uuid references creators on delete cascade, purpose text, expires timestamptz
);
create table if not exists limits (key text primary key, hits int, expires timestamptz);
create table if not exists challenges (
 id uuid primary key, owner uuid references creators, data jsonb not null, status text not null default 'draft',
 feedback text default '', revision int default 1, updated timestamptz default now()
);
create index if not exists by_owner on challenges(owner);
create table if not exists files (
 id uuid primary key, challenge uuid references challenges, filename text, scope text, size bigint, checksum text, ready boolean default false, removed boolean default false, created timestamptz default now()
);
create table if not exists history (challenge uuid, actor uuid, action text, previous jsonb, created timestamptz default now());
-- Site-wide switches managed from the organiser control room (leaderboard mode, opening time, submissions, announcement, organisers, hidden creators).
create table if not exists settings (key text primary key, value jsonb not null, updated timestamptz default now());
