import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, database, direct, post, user } from './harness';
let db: PGlite;
before(async () => {
  db = await database();
});
after(async () => {
  await db?.close();
});
async function context(id: string) {
  return db.transaction(async (tx) => {
    await tx.exec('set local role service_role');
    return (
      await tx.query<{ value: Record<string, unknown> | null }>(
        'select push_context($1) as value',
        [id],
      )
    ).rows[0]!.value;
  });
}
async function notices(recipient: string, kind: string) {
  return (
    await db.query<{ id: string; message_id: string | null }>(
      'select id,message_id from notifications where user_id=$1 and kind=$2 order by created_at',
      [recipient, kind],
    )
  ).rows;
}
test('follow acceptance, replies and comment mentions notify only authorized recipients without duplicates', async () => {
  const owner = await user(db, true),
    follower = await user(db),
    mentioned = await user(db);
  const p = await post(db, owner);
  await asUser(db, follower, "select social_action('follow',$1)", [owner]);
  await asUser(db, owner, "select social_action('accept_follow',$1)", [follower]);
  assert.equal((await notices(follower, 'follow_accepted')).length, 1);
  const root = randomUUID();
  await asUser(db, owner, 'select add_comment($1,$2,$3)', [root, p.id, 'Root']);
  const username = (
    await db.query<{ username: string }>('select username from profiles where id=$1', [mentioned])
  ).rows[0]!.username;
  const reply = randomUUID();
  await asUser(db, follower, 'select add_comment($1,$2,$3,$4)', [
    reply,
    p.id,
    'Reply @' + username,
    root,
  ]);
  assert.equal((await notices(owner, 'reply')).length, 1);
  assert.equal((await notices(mentioned, 'mention')).length, 0);
  await asUser(db, follower, 'select add_comment($1,$2,$3,$4)', [reply, p.id, 'Retry', root]);
  assert.equal((await notices(owner, 'reply')).length, 1);
  await asUser(db, mentioned, "select social_action('follow',$1)", [owner]);
  await asUser(db, owner, "select social_action('accept_follow',$1)", [mentioned]);
  await asUser(db, follower, 'select add_comment($1,$2,$3)', [
    randomUUID(),
    p.id,
    'Hello @' + username,
  ]);
  assert.equal((await notices(mentioned, 'mention')).length, 1);
});
test('message requests, acceptance, reactions, group invitations and read suppression are delivered as distinct events', async () => {
  const a = await user(db),
    b = await user(db);
  const cid = (await asUser<{ id: string }>(db, a, 'select start_direct($1) as id', [b])).rows[0]!
    .id;
  const mid = randomUUID();
  await asUser(db, a, "select send_message($1,$2,'text','Hello')", [mid, cid]);
  const request = (await notices(b, 'message_request'))[0]!;
  assert.equal(request.message_id, mid);
  assert.ok(await context(request.id));
  await asUser(db, b, "select group_action($1,'accept')", [cid]);
  assert.equal((await notices(a, 'message_accepted')).length, 1);
  await asUser(db, b, 'select acknowledge(array[$1::uuid],true)', [mid]);
  assert.equal(await context(request.id), null);
  await asUser(db, b, "select message_action($1,'react')", [mid]);
  const reaction = (await notices(a, 'reaction'))[0]!;
  assert.ok(await context(reaction.id));
  await asUser(db, b, "select message_action($1,'react')", [mid]);
  assert.equal((await notices(a, 'reaction')).length, 1);
  await asUser(db, b, "select message_action($1,'unreact')", [mid]);
  assert.equal(await context(reaction.id), null);
  const group = (
    await asUser<{ id: string }>(db, a, "select create_group('Friends',array[$1::uuid]) as id", [b])
  ).rows[0]!.id;
  assert.equal((await notices(b, 'group_invite')).length, 1);
  await asUser(db, b, "select group_action($1,'accept')", [group]);
  assert.equal((await notices(a, 'group_joined')).length, 1);
});
test('service-role dispatch rechecks blocks, preferences, revoked private posts and conversation mutes', async () => {
  const a = await user(db),
    b = await user(db);
  const p = await post(db, a);
  await asUser(db, b, "select social_action('like',$1)", [p.id]);
  const like = (await notices(a, 'like'))[0]!;
  assert.ok(await context(like.id));
  await asUser(db, a, "select social_action('block',$1)", [b]);
  assert.equal(await context(like.id), null);
  await asUser(db, a, "select social_action('unblock',$1)", [b]);
  await db.query('update preferences set social_enabled=false where user_id=$1', [a]);
  assert.equal(await context(like.id), null);
  await db.query('update preferences set social_enabled=true where user_id=$1', [a]);
  await asUser(db, a, "select social_action('follow',$1)", [b]);
  const cid = (await asUser<{ id: string }>(db, b, 'select start_direct($1) as id', [a])).rows[0]!
    .id;
  await asUser(db, b, "select send_message($1,$2,'text','Hi')", [randomUUID(), cid]);
  const message = (await notices(a, 'message'))[0]!;
  assert.ok(await context(message.id));
  await asUser(db, a, "select group_action($1,'mute')", [cid]);
  assert.equal(await context(message.id), null);
  const privateOwner = await user(db),
    viewer = await user(db);
  const shared = await post(db, privateOwner);
  await asUser(db, viewer, 'select add_comment($1,$2,$3)', [randomUUID(), shared.id, 'Comment']);
  const comment = (await notices(privateOwner, 'comment'))[0]!;
  assert.ok(await context(comment.id));
  await db.query('update profiles set deleting=true where id=$1', [viewer]);
  assert.equal(await context(comment.id), null);
  await assert.rejects(asUser(db, a, 'select push_context($1)', [message.id]), /permission denied/);
  await assert.rejects(asUser(db, a, 'select * from push_deliveries'), /permission denied/);
});

test('events retain the exact message and comment IDs when creation timestamps tie', async () => {
  const a = await user(db),
    b = await user(db);
  const cid = await direct(db, a, b);
  const high = 'ffffffff-ffff-4fff-8fff-fffffffffff1';
  const low = '11111111-1111-4111-8111-111111111111';
  await asUser(
    db,
    a,
    "select send_message($1,$3,'text','First'),send_message($2,$3,'text','Second')",
    [high, low, cid],
  );
  const messages = await db.query<{ message_id: string }>(
    "select message_id from notifications where conversation_id=$1 and user_id=$2 and kind='message'",
    [cid, b],
  );
  assert.deepEqual(new Set(messages.rows.map((row) => row.message_id)), new Set([high, low]));
  const p = await post(db, b);
  await asUser(db, a, "select add_comment($1,$3,'First'),add_comment($2,$3,'Second')", [
    high,
    low,
    p.id,
  ]);
  const comments = await db.query<{ comment_id: string }>(
    "select comment_id from notifications where post_id=$1 and user_id=$2 and kind='comment'",
    [p.id, b],
  );
  assert.deepEqual(new Set(comments.rows.map((row) => row.comment_id)), new Set([high, low]));
});

test('dispatch wakes once per transaction and a network outage preserves both the action and queued job', async () => {
  await db.exec(`create schema vault; create schema net;
    create table vault.decrypted_secrets(name text, decrypted_secret text);
    insert into vault.decrypted_secrets values('loopsocial_worker_url','https://worker.example/push'),('loopsocial_worker_secret','test-worker-secret');
    create table net.calls(url text);
    create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) returns bigint language plpgsql as $$
    begin insert into net.calls values(url); return 1; end $$;`);
  const a = await user(db),
    b = await user(db);
  const p = await post(db, b);
  await asUser(db, a, "select add_comment($1,$3,'One'),add_comment($2,$3,'Two')", [
    randomUUID(),
    randomUUID(),
    p.id,
  ]);
  assert.equal(
    (await db.query<{ count: number }>('select count(*)::integer as count from net.calls')).rows[0]!
      .count,
    1,
  );
  await db.exec(
    `create or replace function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) returns bigint language plpgsql as $$ begin raise exception 'Network unavailable'; end $$;`,
  );
  const c = await user(db);
  await asUser(db, a, "select social_action('follow',$1)", [c]);
  assert.equal((await notices(c, 'follow')).length, 1);
  assert.equal(
    (
      await db.query<{ count: number }>(
        "select count(*)::integer as count from push_jobs j join notifications n on n.id=j.notification_id where n.user_id=$1 and n.kind='follow' and j.sent_at is null",
        [c],
      )
    ).rows[0]!.count,
    1,
  );
});
