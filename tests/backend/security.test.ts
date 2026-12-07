import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, database, direct, media, post, user } from './harness';
let db: PGlite;
before(async () => {
  db = await database();
});
after(async () => {
  await db?.close();
});

test('all migrations and local seed run; signup creates profile and preferences', async () => {
  await db.exec(await readFile('supabase/seed.sql', 'utf8'));
  const rows = (await db.query('select username from profiles order by username')).rows;
  assert.deepEqual(
    rows.map((r) => r.username),
    ['avery', 'maya', 'noah'],
  );
  assert.equal((await db.query('select * from preferences')).rows.length, 3);
});
test('private follows require acceptance; feed, search, deep links and media respect it', async () => {
  const owner = await user(db, true),
    follower = await user(db);
  const p = await post(db, owner);
  assert.equal(
    (await asUser(db, follower, 'select * from posts where id=$1', [p.id])).rows.length,
    0,
  );
  await asUser(db, follower, "select social_action('follow',$1)", [owner]);
  assert.equal(
    (await asUser(db, follower, "select * from feed('explore','#loop')")).rows.length,
    0,
  );
  await asUser(db, owner, "select social_action('accept_follow',$1)", [follower]);
  assert.equal(
    (await asUser(db, follower, 'select * from posts where id=$1', [p.id])).rows.length,
    1,
  );
  assert.equal(
    (await asUser(db, follower, 'select * from media where id=$1', [p.media])).rows.length,
    1,
  );
  await asUser(db, follower, "select social_action('unfollow',$1)", [owner]);
  assert.equal(
    (await asUser(db, follower, 'select get_post($1) as post', [p.id])).rows[0]!.post,
    null,
  );
});
test('third account cannot read conversations, receipts or attachments, or bypass RPC writes', async () => {
  const a = await user(db),
    b = await user(db),
    c = await user(db);
  const cid = await direct(db, a, b);
  const mid = await media(db, a, 'message', cid);
  const message = randomUUID();
  await asUser(db, a, "select send_message($1,$2,'photo','',$3)", [message, cid, mid]);
  for (const table of ['messages', 'memberships', 'receipts']) {
    const rows = await asUser(db, c, `select * from ${table}`);
    assert.equal(rows.rows.length, 0, table);
  }
  assert.equal((await asUser(db, c, 'select * from media where id=$1', [mid])).rows.length, 0);
  await assert.rejects(
    asUser(db, c, "select send_message($1,$2,'text','intrusion')", [randomUUID(), cid]),
    /unavailable/,
  );
  await assert.rejects(
    asUser(db, c, 'insert into memberships(conversation_id,user_id) values($1,$2)', [cid, c]),
    /permission denied/,
  );
  await assert.rejects(
    asUser(db, c, 'update media set verified=true where id=$1', [mid]),
    /permission denied/,
  );
  assert.equal((await asUser(db, b, 'select * from media where id=$1', [mid])).rows.length, 1);
});
test('direct chats reuse their key and retried messages are stored once', async () => {
  const a = await user(db),
    b = await user(db);
  const cid = await direct(db, a, b);
  const id = randomUUID();
  const again = await asUser(db, b, 'select start_direct($1) as id', [a]);
  assert.equal(again.rows[0]!.id, cid);
  for (let i = 0; i < 3; i++)
    await asUser(db, a, "select send_message($1,$2,'text','one message')", [id, cid]);
  assert.equal((await db.query('select * from messages where id=$1', [id])).rows.length, 1);
  assert.equal((await db.query('select * from receipts where message_id=$1', [id])).rows.length, 1);
});
test('delivery and read are recipient acknowledgements; unread remains correct for racing messages', async () => {
  const a = await user(db),
    b = await user(db),
    c = await user(db);
  const cid = await direct(db, a, b);
  const first = randomUUID(),
    second = randomUUID();
  await asUser(db, a, "select send_message($1,$2,'text','first')", [first, cid]);
  await asUser(db, c, 'select acknowledge(array[$1::uuid],true)', [first]);
  assert.equal(
    (await db.query('select delivered_at from receipts where message_id=$1', [first])).rows[0]!
      .delivered_at,
    null,
  );
  await asUser(db, b, 'select acknowledge(array[$1::uuid],false)', [first]);
  assert.ok(
    (await db.query('select delivered_at from receipts where message_id=$1', [first])).rows[0]!
      .delivered_at,
  );
  await asUser(db, a, "select send_message($1,$2,'text','second')", [second, cid]);
  await asUser(db, b, 'select acknowledge(array[$1::uuid],true)', [first]);
  const inbox = await asUser<{ inbox: { id: string; unread: number } }>(
    db,
    b,
    'select * from inbox()',
  );
  assert.equal(inbox.rows.find((row) => row.inbox.id === cid)!.inbox.unread, 1);
  await asUser(db, b, 'select acknowledge(array[$1::uuid],true)', [second]);
  await asUser(db, b, 'select acknowledge(array[$1::uuid],false)', [second]);
  assert.ok(
    (await db.query('select read_at from receipts where message_id=$1', [second])).rows[0]!.read_at,
  );
});
test('shared private posts are checked for the reader, including after access is revoked', async () => {
  const owner = await user(db, true),
    a = await user(db),
    b = await user(db);
  const p = await post(db, owner);
  await asUser(db, a, "select social_action('follow',$1)", [owner]);
  await asUser(db, owner, "select social_action('accept_follow',$1)", [a]);
  const cid = await direct(db, a, b),
    message = randomUUID();
  await asUser(db, a, "select send_message($1,$2,'post','',null,$3)", [message, cid, p.id]);
  const read = () =>
    asUser<{ message_history: { shared_post: unknown } }>(
      db,
      b,
      'select * from message_history($1)',
      [cid],
    );
  assert.equal((await read()).rows[0]!.message_history.shared_post, null);
  await asUser(db, b, "select social_action('follow',$1)", [owner]);
  await asUser(db, owner, "select social_action('accept_follow',$1)", [b]);
  assert.ok((await read()).rows[0]!.message_history.shared_post);
  await asUser(db, b, "select social_action('unfollow',$1)", [owner]);
  assert.equal((await read()).rows[0]!.message_history.shared_post, null);
});
test('expired Stories and their media disappear for viewers and authors', async () => {
  const a = await user(db),
    b = await user(db);
  const story = await post(db, a, 'story');
  assert.equal(
    (await asUser(db, b, 'select * from stories where id=$1', [story.id])).rows.length,
    1,
  );
  await db.query(
    "update stories set created_at=now()-interval '25 hours',expires_at=now()-interval '1 hour' where id=$1",
    [story.id],
  );
  for (const viewer of [a, b]) {
    assert.equal(
      (await asUser(db, viewer, 'select * from stories where id=$1', [story.id])).rows.length,
      0,
    );
    assert.equal(
      (await asUser(db, viewer, 'select * from media where id=$1', [story.media])).rows.length,
      0,
    );
  }
});
test('message settings and one-message stranger requests are enforced on the server', async () => {
  const a = await user(db),
    b = await user(db);
  const cid = (await asUser(db, a, 'select start_direct($1) as id', [b])).rows[0]!.id as string;
  await asUser(db, a, "select send_message($1,$2,'text','hello')", [randomUUID(), cid]);
  await assert.rejects(
    asUser(db, a, "select send_message($1,$2,'text','spam')", [randomUUID(), cid]),
    /accepted/,
  );
  await assert.rejects(media(db, a, 'message', cid), /Accept/);
  await asUser(db, b, "select group_action($1,'decline')", [cid]);
  await assert.rejects(
    asUser(db, a, "select send_message($1,$2,'text','again')", [randomUUID(), cid]),
    /declined/,
  );
  const c = await user(db);
  await asUser(db, b, "select update_preferences('nobody',true,true,true)");
  await assert.rejects(asUser(db, c, 'select start_direct($1)', [b]), /not accepting/);
});
test('blocks remove follows and prevent content, attachment, and direct-chat access', async () => {
  const a = await user(db),
    b = await user(db);
  const cid = await direct(db, a, b);
  const p = await post(db, a);
  const mid = await media(db, a, 'message', cid);
  await asUser(db, a, "select send_message($1,$2,'photo','',$3)", [randomUUID(), cid, mid]);
  await asUser(db, a, "select social_action('block',$1)", [b]);
  assert.equal(
    (await asUser(db, b, 'select * from media where id in ($1,$2)', [mid, p.media])).rows.length,
    0,
  );
  assert.equal(
    (await asUser(db, b, 'select * from messages where conversation_id=$1', [cid])).rows.length,
    0,
  );
  assert.equal((await asUser(db, b, 'select * from profiles where id=$1', [a])).rows.length, 0);
  await assert.rejects(asUser(db, b, 'select start_direct($1)', [a]), /unavailable/);
});
test('group membership changes require admin; leaving revokes history and media access', async () => {
  const a = await user(db),
    b = await user(db),
    c = await user(db);
  const cid = (
    await asUser(db, a, "select create_group('friends',array[$1::uuid,$2::uuid]) as id", [b, c])
  ).rows[0]!.id as string;
  await asUser(db, b, "select group_action($1,'accept')", [cid]);
  await asUser(db, c, "select group_action($1,'accept')", [cid]);
  await assert.rejects(asUser(db, b, "select group_action($1,'remove',$2)", [cid, a]), /Admin/);
  const mid = await media(db, a, 'message', cid),
    id = randomUUID();
  await asUser(db, a, "select send_message($1,$2,'photo','',$3)", [id, cid, mid]);
  assert.equal((await db.query('select * from receipts where message_id=$1', [id])).rows.length, 2);
  await asUser(db, b, "select group_action($1,'leave')", [cid]);
  assert.equal((await asUser(db, b, 'select * from media where id=$1', [mid])).rows.length, 0);
  await asUser(db, a, "select group_action($1,'leave')", [cid]);
  assert.equal(
    (
      await asUser(db, c, 'select role from memberships where user_id=$1 and conversation_id=$2', [
        c,
        cid,
      ])
    ).rows[0]!.role,
    'admin',
  );
});
test('stable feed and message cursors do not skip items with identical timestamps', async () => {
  const a = await user(db),
    b = await user(db);
  const cid = await direct(db, a, b);
  for (let n = 0; n < 4; n++)
    await asUser(db, a, "select send_message($1,$2,'text','cursor')", [randomUUID(), cid]);
  await db.query("update messages set created_at='2026-01-01T00:00:00Z' where conversation_id=$1", [
    cid,
  ]);
  const first = (
    await asUser<{ message_history: { id: string; created_at: string } }>(
      db,
      b,
      'select * from message_history($1,null,null,2)',
      [cid],
    )
  ).rows.map((r) => r.message_history);
  const last = first.at(-1)!;
  const second = (
    await asUser<{ message_history: { id: string } }>(
      db,
      b,
      'select * from message_history($1,$2,$3,2)',
      [cid, last.created_at, last.id],
    )
  ).rows.map((r) => r.message_history);
  assert.equal(new Set([...first, ...second].map((m) => m.id)).size, 4);
});
test('post retries do not duplicate publication; failed uploads cannot publish', async () => {
  const a = await user(db),
    id = randomUUID(),
    mid = await media(db, a);
  await asUser(db, a, "select publish($1,'post','one',array[$2::uuid])", [id, mid]);
  await asUser(db, a, "select publish($1,'post','one',array[$2::uuid])", [id, mid]);
  assert.equal((await db.query('select * from posts where id=$1', [id])).rows.length, 1);
  const invalid = randomUUID();
  await asUser(db, a, "select reserve_media($1,'post','image/png',100)", [invalid]);
  await assert.rejects(
    asUser(db, a, "select publish($1,'post','bad',array[$2::uuid])", [randomUUID(), invalid]),
    /not ready/,
  );
});
test('private storage blocks reads and arbitrary uploads; verified uploads are immutable', async () => {
  const a = await user(db),
    b = await user(db),
    mid = randomUUID();
  await asUser(db, a, "select reserve_media($1,'post','image/png',100)", [mid]);
  await assert.rejects(
    asUser(db, b, "insert into storage.objects(bucket_id,name) values('media',$1)", [
      `${a}/${mid}`,
    ]),
    /row-level security/,
  );
  await asUser(db, a, "insert into storage.objects(bucket_id,name) values('media',$1)", [
    `${a}/${mid}`,
  ]);
  assert.equal((await asUser(db, a, 'select * from storage.objects')).rows.length, 0);
  assert.equal(
    (await asUser(db, a, "update storage.objects set name='replaced' returning *")).rows.length,
    0,
  );
});
test('sender deletion revokes attachments and clears shared content', async () => {
  const a = await user(db),
    b = await user(db);
  const cid = await direct(db, a, b),
    mid = await media(db, a, 'message', cid),
    id = randomUUID();
  await asUser(db, a, "select send_message($1,$2,'photo','secret',$3)", [id, cid, mid]);
  await asUser(db, b, "select message_action($1,'delete')", [id]);
  assert.equal((await asUser(db, b, 'select * from media where id=$1', [mid])).rows.length, 1);
  await asUser(db, a, "select message_action($1,'delete')", [id]);
  assert.equal((await asUser(db, b, 'select * from media where id=$1', [mid])).rows.length, 0);
  assert.equal((await db.query('select body from messages where id=$1', [id])).rows[0]!.body, '');
});
test('anonymous access and internal worker functions are forbidden', async () => {
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.exec('set local role anon');
      await tx.query('select * from feed()');
    }),
    /permission denied/,
  );
  const a = await user(db);
  await assert.rejects(asUser(db, a, 'select * from claim_push_jobs()'), /permission denied/);
  await assert.rejects(
    asUser(db, a, "select notify_user($1,$1,'follow')", [a]),
    /permission denied/,
  );
});
