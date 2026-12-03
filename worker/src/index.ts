import { Room } from './room';
import { isQuotaError } from './room/guardrails';
import {
  busyUpgradeResponse,
  healthResponse,
  jsonResponse,
  preflightResponse,
} from './room/responses';
import { routeRequest } from './room/routes';
import { RoomRegistry } from './registry';

export interface Env {
  ROOMS: DurableObjectNamespace;
  REGISTRY: DurableObjectNamespace;
}

export { Room, RoomRegistry };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return preflightResponse();
    }

    const url = new URL(request.url);
    const route = routeRequest(
      request.method,
      url.pathname,
      request.headers.get('Upgrade'),
    );

    switch (route.kind) {
      case 'health':
        return healthResponse();
      case 'room': {
        const id = env.ROOMS.idFromName(route.roomName);

        try {
          return await env.ROOMS.get(id).fetch(request);
        } catch (error) {
          if (isQuotaError(error)) {
            return busyUpgradeResponse();
          }

          return jsonResponse(
            { error: 'The room server is unavailable. Try again, or play solo.' },
            503,
          );
        }
      }
      case 'invalid-name':
        return jsonResponse({ error: 'Invalid room name.' }, 400);
      case 'upgrade-required':
        return jsonResponse({ error: 'Expected a WebSocket upgrade.' }, 426);
      case 'method-not-allowed':
        return jsonResponse({ error: 'Method not allowed.' }, 405);
      case 'not-found':
        return jsonResponse({ error: 'Not found.' }, 404);
    }
  },
} satisfies ExportedHandler<Env>;
