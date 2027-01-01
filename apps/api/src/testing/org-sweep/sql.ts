import type { PrismaClient } from '@prisma/client';

/**
 * The sweep works on every table, so table and column names are known only at run time. They never go into a statement
 * from here: these functions of the test database take them as values and quote them with `format`.
 */
export async function installSweepFunctions(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRaw`create or replace function _sweep_names(rel regclass, keys int2[]) returns text[] language sql stable as $$
    select array_agg(a.attname::text order by k.ord) from unnest(keys) with ordinality k(n, ord) join pg_attribute a on a.attrelid = rel and a.attnum = k.n $$`;
  await prisma.$executeRaw`create or replace function _sweep_rows(tbl text, col text, val uuid, only_alive boolean, most int) returns setof jsonb language plpgsql as $$
    begin
      return query execute format('select to_jsonb(t) from %I t where %s %s limit $2', tbl,
        case when col is null then '$1::uuid is null' else format('t.%I = $1', col) end,
        case when only_alive then 'and t.deleted_at is null' else '' end) using val, most;
    end $$`;
  await prisma.$executeRaw`create or replace function _sweep_children(tbl text, cols text[], refs text[], refcols text[], org uuid) returns setof jsonb language plpgsql as $$
    declare conditions text;
    begin
      select string_agg(format('t.%I in (select %I from %I where organization_id = $1)', key.col, key.refcol, key.ref), ' or ') into conditions
        from unnest(cols, refs, refcols) as key(col, ref, refcol);
      return query execute format('select to_jsonb(t) from %I t where %s', tbl, conditions) using org;
    end $$`;
  await prisma.$executeRaw`create or replace function _sweep_insert(tbl text, data jsonb) returns void language plpgsql as $$
    declare names text;
    begin
      select string_agg(format('%I', key), ', ') into names from jsonb_object_keys(data) as key;
      execute format('insert into %I (%s) select %s from jsonb_populate_record(null::%I, $1)', tbl, names, names, tbl) using data;
    end $$`;
  await prisma.$executeRaw`create or replace function _sweep_mark(tbl text, col text, owner_column text, org uuid, mark text, max_length int) returns void language plpgsql as $$
    begin
      execute format('update %I set %I = $1 || '' '' || %s where %I = $2 and %I is not null', tbl, col,
        case when max_length is null then format('%I', col) else format('left(%I, %s)', col, max_length - length(mark) - 1) end, owner_column, col) using mark, org;
    end $$`;
  await prisma.$executeRaw`create or replace function _sweep_watch() returns trigger language plpgsql as $$
    declare owner text;
    begin
      owner := case when TG_OP = 'DELETE' then to_jsonb(old)->>TG_ARGV[1] else to_jsonb(new)->>TG_ARGV[1] end;
      if owner = TG_ARGV[0] then insert into _sweep_log (tbl, op) values (TG_TABLE_NAME, TG_OP); end if;
      return null;
    end $$`;
  await prisma.$executeRaw`create or replace function _sweep_attach(tbl text, victim text, owner_column text) returns void language plpgsql as $$
    begin
      execute format('create trigger _sweep_watch after insert or update or delete on %I for each row execute function _sweep_watch(%L, %L)', tbl, victim, owner_column);
    end $$`;
  await prisma.$executeRaw`create or replace function _sweep_remove(tbl text, col text, ids uuid[]) returns void language plpgsql as $$
    begin
      execute format('delete from %I where %I = any($1)', tbl, col) using ids;
    end $$`;
  await prisma.$executeRaw`create or replace function _sweep_remove_children(tbl text, col text, ref text, refcol text, orgs uuid[]) returns void language plpgsql as $$
    begin
      execute format('delete from %I where %I in (select %I from %I where organization_id = any($1))', tbl, col, refcol, ref) using orgs;
    end $$`;
}
