import { describe, expect, it } from 'vitest';
import { isValidRoomName, normalizeRoomName } from '../src/room/name';
import { healthResponse } from '../src/room/responses';
import { routeRequest } from '../src/room/routes';

describe('normalizeRoomName', () => {
  it('trims, lower-cases, and joins inner whitespace with one hyphen', () => {
    expect(normalizeRoomName('  Meme   Night\tClub  ')).toBe('meme-night-club');
  });

  it('accepts only 3-24 characters of a-z, 0-9, and hyphen after normalization', () => {
    expect(isValidRoomName('meme-night')).toBe(true);
    expect(isValidRoomName('ab')).toBe(false);
    expect(isValidRoomName('Meme')).toBe(false);
    expect(isValidRoomName('meme_night')).toBe(false);
    expect(isValidRoomName('a'.repeat(25))).toBe(false);
  });
});

describe('routeRequest', () => {
  it('routes GET /health to the health response', () => {
    expect(routeRequest('GET', '/health', null)).toEqual({ kind: 'health' });
  });

  it('routes a WebSocket upgrade to the normalized room name', () => {
    expect(routeRequest('GET', '/room/Meme%20Night', 'websocket')).toEqual({
      kind: 'room',
      roomName: 'meme-night',
    });
  });

  it('rejects room names that are not valid after normalization', () => {
    expect(routeRequest('GET', '/room/ab', 'websocket')).toEqual({
      kind: 'invalid-name',
    });
    expect(routeRequest('GET', '/room/Meme_Night', 'websocket')).toEqual({
      kind: 'invalid-name',
    });
  });

  it('requires a WebSocket upgrade for a room path', () => {
    expect(routeRequest('GET', '/room/meme-night', null)).toEqual({
      kind: 'upgrade-required',
    });
  });

  it('returns not found for unknown paths', () => {
    expect(routeRequest('GET', '/unknown', null)).toEqual({
      kind: 'not-found',
    });
  });
});

describe('healthResponse', () => {
  it('returns JSON with CORS headers for the static site', async () => {
    const response = healthResponse();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    await expect(response.json()).resolves.toEqual({ ok: true });
  });
});
