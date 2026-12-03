import { isValidRoomName, normalizeRoomName } from './name';

export type Route =
  | { kind: 'health' }
  | { kind: 'room'; roomName: string }
  | { kind: 'invalid-name' }
  | { kind: 'upgrade-required' }
  | { kind: 'method-not-allowed' }
  | { kind: 'not-found' };

const ROOM_PATH_PATTERN = /^\/room\/([^/]+)\/?$/;

function decodePathSegment(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

/**
 * Maps an incoming request to a response or a normalized Durable Object name.
 * Pure so the routing rules can be tested without the Workers runtime.
 */
export function routeRequest(
  method: string,
  pathname: string,
  upgrade: string | null,
): Route {
  if (pathname === '/health') {
    return method.toUpperCase() === 'GET'
      ? { kind: 'health' }
      : { kind: 'method-not-allowed' };
  }

  const match = ROOM_PATH_PATTERN.exec(pathname);
  if (match === null) {
    return { kind: 'not-found' };
  }

  if (method.toUpperCase() !== 'GET') {
    return { kind: 'method-not-allowed' };
  }

  if (upgrade?.toLowerCase() !== 'websocket') {
    return { kind: 'upgrade-required' };
  }

  const decoded = decodePathSegment(match[1]);
  if (decoded === null) {
    return { kind: 'invalid-name' };
  }

  const roomName = normalizeRoomName(decoded);
  return isValidRoomName(roomName)
    ? { kind: 'room', roomName }
    : { kind: 'invalid-name' };
}
