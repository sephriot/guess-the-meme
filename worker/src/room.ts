import type { ServerMessage } from '../../src/multiplayer/protocol';
import { decodeClientMessage } from './room/messages';

function messageText(message: string | ArrayBuffer): string {
  return typeof message === 'string'
    ? message
    : new TextDecoder().decode(message);
}

/**
 * One Durable Object per normalized room name. MP0.1 only wires up the
 * Hibernation API and echoes valid client messages; lobby rules arrive later.
 */
export class Room implements DurableObject {
  constructor(private readonly ctx: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.ctx.acceptWebSocket(server);

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    const text = messageText(message);

    if (decodeClientMessage(text) === null) {
      const error: ServerMessage = {
        type: 'error',
        code: 'bad-message',
        message: 'Expected a JSON message with a known type.',
      };
      ws.send(JSON.stringify(error));
      return;
    }

    ws.send(text);
  }

  async webSocketClose(
    ws: WebSocket,
    code: number,
    reason: string,
    _wasClean: boolean,
  ): Promise<void> {
    ws.close(code, reason);
  }

  async webSocketError(ws: WebSocket, _error: unknown): Promise<void> {
    ws.close(1011, 'WebSocket error');
  }
}
