import type { ClientMessage } from '../../../src/multiplayer/protocol';

const CLIENT_MESSAGE_TYPES = new Set([
  'hello',
  'ready',
  'unready',
  'clip-ready',
  'clip-failed',
  'answer',
  'leave',
]);

/**
 * MP0.1 only needs to recognize a well-formed client message so the room stub
 * can echo it. The lobby will validate each message body as it is implemented.
 */
export function decodeClientMessage(raw: string): ClientMessage | null {
  let value: unknown;

  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof value !== 'object' || value === null) {
    return null;
  }

  const type = (value as { type?: unknown }).type;
  if (typeof type !== 'string' || !CLIENT_MESSAGE_TYPES.has(type)) {
    return null;
  }

  return value as ClientMessage;
}
