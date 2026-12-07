import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
export async function database() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage;
    create table auth.users(id uuid primary key,instance_id uuid,aud text,role text,email text,encrypted_password text,email_confirmed_at timestamptz,raw_app_meta_data jsonb,raw_user_meta_data jsonb,created_at timestamptz,updated_at timestamptz,confirmation_token text,recovery_token text,email_change_token_new text,email_change text);
    create table auth.identities(id uuid primary key,user_id uuid references auth.users on delete cascade,provider_id text,identity_data jsonb,provider text,created_at timestamptz,updated_at timestamptz,last_sign_in_at timestamptz,unique(provider_id,provider));
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid default gen_random_uuid(),bucket_id text references storage.buckets,name text,created_at timestamptz default now(),unique(bucket_id,name));
    alter table storage.objects enable row level security;
    grant usage on schema public,auth,storage to anon,authenticated,service_role;
    grant execute on function auth.uid() to anon,authenticated,service_role;
    grant select,insert,update,delete on storage.objects to authenticated;
    create publication supabase_realtime;
  `);
  for (const file of (await readdir('supabase/migrations'))
    .filter((file) => file.endsWith('.sql'))
    .sort()) {
    try {
      await db.exec(await readFile(`supabase/migrations/${file}`, 'utf8'));
    } catch (error) {
      throw new Error(`Migration ${file}: ${error instanceof Error ? error.message : error}`, {
        cause: error,
      });
    }
  }
  return db;
}
export function asUser<T extends Record<string, unknown> = Record<string, unknown>>(
  db: PGlite,
  user: string,
  sql: string,
  params: unknown[] = [],
) {
  return db.transaction(async (tx) => {
    await tx.exec('set local role authenticated');
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [user]);
    return tx.query<T>(sql, params);
  });
}
export async function user(db: PGlite, privateProfile = false) {
  const id = randomUUID();
  await db.query('insert into auth.users(id,email) values($1,$2)', [id, `${id}@test.local`]);
  if (privateProfile) await db.query('update profiles set is_private=true where id=$1', [id]);
  return id;
}
export async function direct(db: PGlite, sender: string, recipient: string) {
  await asUser(db, recipient, "select social_action('follow',$1)", [sender]);
  return (await asUser<{ id: string }>(db, sender, 'select start_direct($1) as id', [recipient]))
    .rows[0]!.id;
}
export async function media(
  db: PGlite,
  owner: string,
  scope = 'post',
  conversation: string | null = null,
) {
  const id = randomUUID();
  await asUser(db, owner, "select reserve_media($1,$2,'image/png',68,null,$3)", [
    id,
    scope,
    conversation,
  ]);
  // Only the trusted Edge verifier can set this flag. Storage HTTP and byte validation are tested separately.
  await db.query('update media set verified=true where id=$1', [id]);
  return id;
}
export async function post(db: PGlite, owner: string, kind = 'post') {
  const id = randomUUID();
  const mid = await media(db, owner, kind === 'story' ? 'story' : 'post');
  await asUser(db, owner, "select publish($1,$2,'Hello #loop',array[$3::uuid])", [id, kind, mid]);
  return { id, media: mid };
}
