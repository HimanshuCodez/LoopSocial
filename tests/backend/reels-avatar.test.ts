import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, database, media, post, user } from './harness';

let db: PGlite;
before(async () => {
  db = await database();
});
after(async () => {
  await db?.close();
});

async function video(owner: string, kind = 'post') {
  const mid = randomUUID(),
    id = randomUUID();
  await asUser(db, owner, "select reserve_media($1,'post','video/mp4',100,1000)", [mid]);
  await db.query('update media set verified=true where id=$1', [mid]);
  await asUser(db, owner, "select publish($1,$2,'video',array[$3::uuid])", [id, kind, mid]);
  return id;
}
async function reels(
  viewer: string,
  owner: string,
  time: string | null = null,
  id: string | null = null,
  limit = 15,
) {
  return (
    await asUser<{ feed: { id: string; created_at: string } }>(
      db,
      viewer,
      "select * from feed('reels','',$1,$2,$3,$4)",
      [owner, time, id, limit],
    )
  ).rows.map((row) => row.feed);
}

test('Reels includes video posts and Reels, excludes photos and paginates tied timestamps', async () => {
  const owner = await user(db),
    viewer = await user(db);
  const ids = [];
  for (let n = 0; n < 16; n++) ids.push(await video(owner, n % 2 ? 'post' : 'reel'));
  await post(db, owner);
  await db.query("update posts set created_at='2026-12-10T01:00:00Z' where author_id=$1", [owner]);
  const first = await reels(viewer, owner);
  const last = first.at(-1)!;
  const second = await reels(viewer, owner, last.created_at, last.id);
  assert.equal(first.length, 15);
  assert.equal(second.length, 1);
  assert.deepEqual(new Set([...first, ...second].map((item) => item.id)), new Set(ids));
});

test('video discovery still respects private profiles, mutes, blocks and deletion', async () => {
  const owner = await user(db, true),
    viewer = await user(db);
  const id = await video(owner);
  assert.equal((await reels(viewer, owner)).length, 0);
  await asUser(db, viewer, "select social_action('follow',$1)", [owner]);
  assert.equal((await reels(viewer, owner)).length, 0);
  await asUser(db, owner, "select social_action('accept_follow',$1)", [viewer]);
  assert.equal((await reels(viewer, owner))[0]?.id, id);
  await asUser(db, viewer, "select social_action('mute',$1)", [owner]);
  assert.equal((await reels(viewer, owner)).length, 0);
  await asUser(db, viewer, "select social_action('unmute',$1)", [owner]);
  await asUser(db, owner, "select social_action('block',$1)", [viewer]);
  assert.equal((await reels(viewer, owner)).length, 0);
  await asUser(db, owner, "select social_action('delete_post',$1)", [id]);
  assert.equal((await reels(owner, owner)).length, 0);
});

test('avatar saves only an owned verified image and does not change other profile fields', async () => {
  const owner = await user(db),
    stranger = await user(db);
  const image = await media(db, owner, 'avatar');
  const foreign = await media(db, stranger, 'avatar');
  const wrongScope = await media(db, owner);
  const pending = randomUUID();
  await asUser(db, owner, "select reserve_media($1,'avatar','image/png',100)", [pending]);
  const before = (await db.query('select * from profiles where id=$1', [owner])).rows[0]!;
  for (const invalid of [foreign, wrongScope, pending, null]) {
    await assert.rejects(
      asUser(db, owner, 'select update_avatar($1)', [invalid]),
      /Invalid avatar/,
    );
  }
  await asUser(db, owner, 'select update_avatar($1)', [image]);
  const saved = (await db.query('select * from profiles where id=$1', [owner])).rows[0]!;
  assert.equal(saved.avatar_id, image);
  for (const field of ['username', 'display_name', 'bio', 'website', 'is_private'])
    assert.equal(saved[field], before[field]);
  await assert.rejects(
    db.exec(`set role anon; select update_avatar('${image}');`),
    /permission denied/,
  );
  await db.exec('reset role');
});
