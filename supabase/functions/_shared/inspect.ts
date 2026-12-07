// Validate bytes on the server. The mobile client's file type and duration are untrusted.
export function inspectMedia(bytes: Uint8Array, expectedMime: string): { duration: number | null } {
  if (!bytes.length || bytes.length > 50 * 1024 * 1024) throw new Error('Invalid media size');
  const ascii = (start: number, length: number) =>
    String.fromCharCode(...bytes.subarray(start, start + length));
  if (expectedMime.startsWith('image/')) {
    if (bytes.length > 10 * 1024 * 1024) throw new Error('Image too large');
    const valid =
      expectedMime === 'image/jpeg'
        ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
        : expectedMime === 'image/png'
          ? bytes[0] === 137 && ascii(1, 3) === 'PNG' && bytes[4] === 13 && bytes[5] === 10
          : expectedMime === 'image/webp' && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP';
    if (!valid || bytes.length < 24) throw new Error('Image content does not match its type');
    return { duration: null };
  }
  if (!['video/mp4', 'video/quicktime', 'audio/mp4'].includes(expectedMime) || bytes.length < 24)
    throw new Error('Unsupported media');
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let duration: number | null = null;
  const handlers = new Set<string>();
  let hasFormat = false;
  function scan(start: number, end: number, depth: number) {
    if (depth > 8) throw new Error('Invalid media structure');
    for (let at = start; at + 8 <= end;) {
      let size = data.getUint32(at);
      const type = ascii(at + 4, 4);
      let header = 8;
      if (size === 1) {
        if (at + 16 > end) throw new Error('Truncated media');
        size = Number(data.getBigUint64(at + 8));
        header = 16;
      }
      if (size === 0) size = end - at;
      if (size < header || at + size > end || !Number.isSafeInteger(size))
        throw new Error('Invalid media structure');
      const payload = at + header;
      if (type === 'ftyp') hasFormat = true;
      if (type === 'mvhd') {
        const version = bytes[payload];
        const offset = payload + (version === 1 ? 20 : 12);
        const required = version === 1 ? 12 : 8;
        if (offset + required > at + size || (version !== 0 && version !== 1))
          throw new Error('Invalid duration');
        const scale = data.getUint32(offset);
        const ticks =
          version === 1 ? Number(data.getBigUint64(offset + 4)) : data.getUint32(offset + 4);
        if (!scale || !ticks) throw new Error('Missing duration');
        duration = Math.ceil((ticks / scale) * 1000);
      }
      if (type === 'hdlr' && payload + 12 <= at + size) handlers.add(ascii(payload + 8, 4));
      if (['moov', 'trak', 'mdia'].includes(type)) scan(payload, at + size, depth + 1);
      at += size;
    }
  }
  scan(0, bytes.length, 0);
  if (!hasFormat || duration === null || duration <= 0 || duration > 60000)
    throw new Error(
      'Videos and voice notes must be at most 60 seconds and include duration metadata',
    );
  if (
    expectedMime === 'audio/mp4'
      ? !handlers.has('soun') || handlers.has('vide')
      : !handlers.has('vide')
  )
    throw new Error('Media tracks do not match the declared type');
  return { duration };
}
