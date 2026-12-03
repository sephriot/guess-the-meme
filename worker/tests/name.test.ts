import { describe, expect, it } from 'vitest';
import { normalizeRoomName } from '../src/room/name';

describe('normalizeRoomName', () => {
  it('trims, lower-cases, and collapses inner whitespace to one hyphen', () => {
    expect(normalizeRoomName('  Friday  Night ')).toBe('friday-night');
    expect(normalizeRoomName('Meme\tNight\nClub')).toBe('meme-night-club');
  });

  it('keeps valid letters, digits, and hyphens', () => {
    expect(normalizeRoomName('room-42')).toBe('room-42');
    expect(normalizeRoomName('Room--42')).toBe('room--42');
  });

  it('rejects names shorter than three characters after trimming', () => {
    expect(normalizeRoomName('ab')).toBeNull();
    expect(normalizeRoomName('  a  ')).toBeNull();
    expect(normalizeRoomName('   ')).toBeNull();
  });

  it('rejects names longer than 24 characters', () => {
    expect(normalizeRoomName('a'.repeat(24))).toBe('a'.repeat(24));
    expect(normalizeRoomName('a'.repeat(25))).toBeNull();
  });

  it('rejects characters outside a-z, 0-9, and hyphen', () => {
    expect(normalizeRoomName('meme_night')).toBeNull();
    expect(normalizeRoomName('meme-night!')).toBeNull();
    expect(normalizeRoomName('meme/night')).toBeNull();
  });

  it('normalizes case and spacing before validating', () => {
    expect(normalizeRoomName(' Friday   Night ')).toBe(
      normalizeRoomName('friday night'),
    );
    expect(normalizeRoomName('Meme')).toBe('meme');
  });
});
