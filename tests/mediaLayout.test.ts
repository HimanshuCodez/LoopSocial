import test from 'node:test';
import assert from 'node:assert/strict';
import { mediaAspectRatio, mediaDisplayHeight } from '../src/lib/mediaLayout';

test('landscape, portrait, square and panoramic media retain their proportions', () => {
  for (const [width, height, expected] of [
    [1920, 1080, 180],
    [1080, 1920, (320 * 1920) / 1080],
    [1200, 1200, 320],
    [4000, 1000, 80],
  ]) {
    assert.equal(mediaDisplayHeight(320, mediaAspectRatio(width, height), 600), expected);
  }
});

test('extremely tall media fits within the available screen and adapts on rotation', () => {
  const ratio = mediaAspectRatio(600, 4000);
  assert.equal(mediaDisplayHeight(320, ratio, 600), 600);
  assert.equal(mediaDisplayHeight(720, ratio, 300), 300);
  assert.equal(mediaDisplayHeight(600, mediaAspectRatio(1920, 1080), 800), 337.5);
});

test('missing or invalid metadata uses a stable square while media loads', () => {
  for (const value of [undefined, 0, -1, NaN, Infinity]) {
    assert.equal(mediaAspectRatio(value, 1080), undefined);
    assert.equal(mediaAspectRatio(1080, value), undefined);
    assert.equal(mediaDisplayHeight(320, value, 600), 320);
  }
});
