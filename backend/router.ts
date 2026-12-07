type Handler = (request: Request) => Response | Promise<Response>;
export function createRouter(handlers: Record<string, Handler>, downloadUrl?: string): Handler {
  return async (request) => {
    const url = new URL(request.url);
    if (url.pathname === '/health' && request.method === 'GET') {
      return Response.json({ status: 'ok', service: 'LoopSocial' });
    }
    if (url.pathname === '/downloads/LoopSocial.apk' && request.method === 'GET') {
      if (!downloadUrl) return new Response('APK is not available yet', { status: 404 });
      const target = new URL(downloadUrl);
      if (
        target.protocol !== 'https:' ||
        target.hostname !== 'expo.dev' ||
        !target.pathname.startsWith('/artifacts/eas/')
      ) {
        return new Response('Invalid APK download configuration', { status: 503 });
      }
      const result = await fetch(target);
      if (!result.ok) return new Response('APK download temporarily unavailable', { status: 502 });
      return new Response(result.body, {
        headers: {
          'Content-Type': 'application/vnd.android.package-archive',
          'Content-Disposition': 'attachment; filename="LoopSocial.apk"',
          'Cache-Control': 'no-store',
        },
      });
    }
    const match = /^\/functions\/v1\/([a-z-]+)\/?$/.exec(url.pathname);
    const handler = match?.[1] ? handlers[match[1]] : undefined;
    return handler ? handler(request) : new Response('Not found', { status: 404 });
  };
}
