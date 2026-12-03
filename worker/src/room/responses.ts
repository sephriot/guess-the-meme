import { MULTIPLAYER_BUSY_MESSAGE } from '../../../src/multiplayer/protocol';

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
} as const;

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export function healthResponse(): Response {
  return jsonResponse({ ok: true });
}

/**
 * A Worker-level quota failure happens before the room Durable Object can send
 * an error, so the Worker opens a one-shot WebSocket and sends the same
 * `quota-exhausted` message the client already knows how to render.
 */
export function busyUpgradeResponse(): Response {
  try {
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    server.accept();
    server.send(
      JSON.stringify({
        type: 'error',
        code: 'quota-exhausted',
        message: MULTIPLAYER_BUSY_MESSAGE,
      }),
    );
    server.close(1013, 'quota-exhausted');

    return new Response(null, { status: 101, webSocket: client });
  } catch {
    return jsonResponse(
      { code: 'quota-exhausted', error: MULTIPLAYER_BUSY_MESSAGE },
      503,
    );
  }
}

export function preflightResponse(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
