import { describe, expect, it } from 'vitest';
import { decodeClientMessage } from '../src/room/messages';

describe('decodeClientMessage', () => {
  it('accepts a known client message type', () => {
    expect(decodeClientMessage('{"type":"ready"}')).toEqual({ type: 'ready' });
  });

  it('rejects malformed JSON and unknown message types', () => {
    expect(decodeClientMessage('not json')).toBeNull();
    expect(decodeClientMessage('{"type":"shrug"}')).toBeNull();
    expect(decodeClientMessage('null')).toBeNull();
  });
});
