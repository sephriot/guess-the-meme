import { Room } from './room';
import {
  healthResponse,
  jsonResponse,
  preflightResponse,
} from './room/responses';
import { routeRequest } from './room/routes';

export interface Env {
  ROOMS: DurableObjectNamespace;
}

export { Room };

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
        return env.ROOMS.get(id).fetch(request);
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
