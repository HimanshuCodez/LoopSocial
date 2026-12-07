import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectMedia } from '../supabase/functions/_shared/inspect';
const atom = (name: string, payload: Buffer) => {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(payload.length + 8);
  header.write(name, 4);
  return Buffer.concat([header, payload]);
};
function mp4(duration: number, handler = 'vide') {
  const movie = Buffer.alloc(24);
  movie.writeUInt32BE(1000, 12);
  movie.writeUInt32BE(duration, 16);
  const track = Buffer.alloc(16);
  track.write(handler, 8);
  return Buffer.concat([
    atom('ftyp', Buffer.from('isom0000')),
    atom(
      'moov',
      Buffer.concat([atom('mvhd', movie), atom('trak', atom('mdia', atom('hdlr', track)))]),
    ),
  ]);
}
test('server reads MP4 duration and tracks instead of trusting upload metadata', () => {
  assert.equal(inspectMedia(mp4(60000), 'video/mp4').duration, 60000);
  assert.equal(inspectMedia(mp4(1200, 'soun'), 'audio/mp4').duration, 1200);
  assert.throws(() => inspectMedia(mp4(60001), 'video/mp4'));
  assert.throws(() => inspectMedia(mp4(1200), 'audio/mp4'));
  assert.throws(() => inspectMedia(mp4(1200, 'soun'), 'video/mp4'));
});
test('server rejects fake image headers and truncated video atoms', () => {
  assert.throws(() => inspectMedia(Buffer.from('<html>not a photo</html>'), 'image/jpeg'));
  const corrupt = mp4(1000);
  corrupt.writeUInt32BE(9999999, 0);
  assert.throws(() => inspectMedia(corrupt, 'video/mp4'));
  assert.throws(() => inspectMedia(Buffer.alloc(100), 'video/mp4'));
});
test('a valid PNG passes content validation', () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXioAAAAASUVORK5CYII=',
    'base64',
  );
  assert.deepEqual(inspectMedia(png, 'image/png'), { duration: null });
});
