import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('styles', () => {
  it('keeps the media loading overlay hidden when the hidden attribute is set', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

    expect(css).toMatch(/\.media-loading\[hidden\]\s*\{[^}]*display:\s*none;?/);
  });
});
