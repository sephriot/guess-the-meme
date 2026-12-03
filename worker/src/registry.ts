import type { GuardMode, GuardState } from './room/guardrails';
import {
  DAILY_GUARD_OPERATION_SOFT_LIMIT,
  MAX_LIVE_ROOMS,
  decideGuard,
  liveRoomCount,
  normalizeGuardState,
  releaseGuard,
} from './room/guardrails';
import { jsonResponse } from './room/responses';

const REGISTRY_STATE_KEY = 'registry';

async function readJsonBody(
  request: Request,
): Promise<Record<string, unknown> | null> {
  try {
    const value = (await request.json()) as unknown;

    return typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function isGuardMode(value: unknown): value is GuardMode {
  return value === 'create' || value === 'join';
}

/**
 * A single SQLite-backed Durable Object tracks how many rooms are live and how
 * many guarded create/join attempts the current UTC day has used.
 *
 * The registry never stores media, player data, or room contents. It only
 * holds one small counter, so it is cheap to keep on the Workers Free plan.
 */
export class RoomRegistry implements DurableObject {
  private state: GuardState | null = null;

  constructor(private readonly ctx: DurableObjectState) {
    this.ctx.blockConcurrencyWhile(async () => {
      this.state =
        (await this.ctx.storage.get<GuardState>(REGISTRY_STATE_KEY)) ?? null;
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const now = Date.now();

    if (url.pathname === '/guard' && request.method === 'POST') {
      return this.guard(request, now);
    }

    if (url.pathname === '/release' && request.method === 'POST') {
      return this.release(request, now);
    }

    if (url.pathname === '/status' && request.method === 'GET') {
      return this.status(now);
    }

    return jsonResponse({ error: 'Not found.' }, 404);
  }

  private async guard(request: Request, now: number): Promise<Response> {
    const body = await readJsonBody(request);
    const mode = body?.mode;
    const roomName = body?.roomName;

    if (!isGuardMode(mode) || typeof roomName !== 'string' || roomName === '') {
      return jsonResponse({ error: 'Invalid guard request.' }, 400);
    }

    const current = normalizeGuardState(this.state, now);
    const decision = decideGuard(current, mode, roomName, now);

    if (decision.state !== this.state) {
      this.state = decision.state;
      await this.ctx.storage.put(REGISTRY_STATE_KEY, this.state);
    }

    return jsonResponse(
      decision.allowed
        ? { allowed: true }
        : { allowed: false, reason: decision.reason },
    );
  }

  private async release(request: Request, now: number): Promise<Response> {
    const body = await readJsonBody(request);
    const roomName = body?.roomName;

    if (typeof roomName !== 'string' || roomName === '') {
      return jsonResponse({ error: 'Invalid release request.' }, 400);
    }

    const current = normalizeGuardState(this.state, now);
    const next = releaseGuard(current, roomName);

    if (next !== current) {
      this.state = next;
      await this.ctx.storage.put(REGISTRY_STATE_KEY, this.state);
    }

    return jsonResponse({ ok: true });
  }

  private status(now: number): Response {
    const state = normalizeGuardState(this.state, now);

    return jsonResponse({
      day: state.day,
      operations: state.operations,
      liveRooms: liveRoomCount(state),
      maxLiveRooms: MAX_LIVE_ROOMS,
      dailySoftLimit: DAILY_GUARD_OPERATION_SOFT_LIMIT,
    });
  }
}
