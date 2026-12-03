import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchGifMp4Url, GiphyError } from '../src/data/giphy';

const API_KEY = 'test-api-key';
const FIXED_HEIGHT_MP4 =
  'https://media.giphy.com/media/abc123/giphy.mp4?cid=keep-this-query';
const DOWNSIZED_MP4 =
  'https://media.giphy.com/media/abc123/giphy-downsized.mp4?cid=keep-this-query';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function gifResponse(images: Record<string, unknown>): Response {
  return jsonResponse({ data: { images } });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('fetchGifMp4Url', () => {
  it('prefers the fixed_height MP4 rendition without rewriting its query string', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      gifResponse({
        fixed_height: { mp4: FIXED_HEIGHT_MP4 },
        downsized_small: { mp4: DOWNSIZED_MP4 },
      }),
    );

    const url = await fetchGifMp4Url('abc123', API_KEY);

    expect(url).toBe(FIXED_HEIGHT_MP4);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const requestUrl = new URL(String(fetchMock.mock.calls[0][0]));
    expect(requestUrl.pathname).toBe('/v1/gifs/abc123');
  });

  it('falls back to downsized_small when fixed_height has no MP4', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      gifResponse({
        fixed_height: {},
        downsized_small: { mp4: DOWNSIZED_MP4 },
      }),
    );

    await expect(fetchGifMp4Url('abc123', API_KEY)).resolves.toBe(
      DOWNSIZED_MP4,
    );
  });

  it('uses VITE_GIPHY_API_KEY when no key is passed', async () => {
    vi.stubEnv('VITE_GIPHY_API_KEY', 'env-test-key');
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(gifResponse({ fixed_height: { mp4: FIXED_HEIGHT_MP4 } }));

    await expect(fetchGifMp4Url('abc123')).resolves.toBe(FIXED_HEIGHT_MP4);

    const requestUrl = new URL(String(fetchMock.mock.calls[0][0]));
    expect(requestUrl.searchParams.get('api_key')).toBe('env-test-key');
  });

  it('throws a typed error when the API key is missing', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');

    await expect(fetchGifMp4Url('abc123', '')).rejects.toMatchObject({
      name: 'GiphyError',
      code: 'MISSING_API_KEY',
    });
    await expect(fetchGifMp4Url('abc123', '')).rejects.toBeInstanceOf(
      GiphyError,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws a typed error when no key exists in the environment', async () => {
    vi.stubEnv('VITE_GIPHY_API_KEY', '');
    const fetchMock = vi.spyOn(globalThis, 'fetch');

    await expect(fetchGifMp4Url('abc123')).rejects.toMatchObject({
      code: 'MISSING_API_KEY',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws a typed error when the Giphy ID is missing', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');

    await expect(fetchGifMp4Url('   ', API_KEY)).rejects.toMatchObject({
      name: 'GiphyError',
      code: 'MISSING_ID',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws a typed error for a 401 response', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ message: 'Unauthorized' }, 401),
    );

    await expect(fetchGifMp4Url('abc123', API_KEY)).rejects.toMatchObject({
      name: 'GiphyError',
      code: 'UNAUTHORIZED',
      status: 401,
    });
  });

  it('throws a typed error for a 429 response', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ message: 'Too Many Requests' }, 429),
    );

    await expect(fetchGifMp4Url('abc123', API_KEY)).rejects.toMatchObject({
      name: 'GiphyError',
      code: 'RATE_LIMITED',
      status: 429,
    });
  });

  it('throws a typed error when the GIF has no supported MP4 rendition', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      gifResponse({ fixed_height: { url: 'not-an-mp4' } }),
    );

    await expect(fetchGifMp4Url('abc123', API_KEY)).rejects.toMatchObject({
      code: 'MISSING_MP4',
    });
  });

  it('does not include the API key in error messages', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ message: 'Unauthorized' }, 401),
    );

    const error = await fetchGifMp4Url('abc123', API_KEY).catch(
      (caught: unknown) => caught,
    );

    expect(error).toBeInstanceOf(GiphyError);
    expect((error as Error).message).not.toContain(API_KEY);
  });
});
