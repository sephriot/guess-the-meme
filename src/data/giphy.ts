const GIPHY_GIFS_ENDPOINT = 'https://api.giphy.com/v1/gifs';
const GIPHY_MEDIA_ENDPOINT = 'https://media.giphy.com/media';
const GIPHY_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

export type GiphyErrorCode =
  | 'MISSING_ID'
  | 'INVALID_ID'
  | 'MISSING_API_KEY'
  | 'UNAUTHORIZED'
  | 'RATE_LIMITED'
  | 'HTTP_ERROR'
  | 'NETWORK_ERROR'
  | 'INVALID_RESPONSE'
  | 'MISSING_MP4';

export class GiphyError extends Error {
  readonly code: GiphyErrorCode;
  readonly status?: number;

  constructor(code: GiphyErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'GiphyError';
    this.code = code;
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeGiphyId(giphyId: string): string {
  const id = typeof giphyId === 'string' ? giphyId.trim() : '';

  if (id.length === 0) {
    throw new GiphyError('MISSING_ID', 'Missing Giphy ID.');
  }

  if (!GIPHY_ID_PATTERN.test(id)) {
    throw new GiphyError('INVALID_ID', 'Invalid Giphy ID.');
  }

  return id;
}

/**
 * Builds the public MP4 URL for a Giphy ID. This is a pure, synchronous helper:
 * playback does not need an API key or an `api.giphy.com` request.
 */
export function resolveGifMp4Url(giphyId: string): string {
  const id = normalizeGiphyId(giphyId);

  return `${GIPHY_MEDIA_ENDPOINT}/${encodeURIComponent(id)}/giphy.mp4`;
}

function readApiKey(apiKey?: string): string | null {
  const candidate =
    typeof apiKey === 'string'
      ? apiKey
      : typeof import.meta.env.VITE_GIPHY_API_KEY === 'string'
        ? import.meta.env.VITE_GIPHY_API_KEY
        : '';
  const key = candidate.trim();

  return key.length > 0 ? key : null;
}

/** True when an optional API key is available for the fallback request. */
export function hasGiphyApiKey(): boolean {
  return readApiKey() !== null;
}

function resolveApiKey(apiKey: string | undefined): string {
  const key = readApiKey(apiKey);

  if (key === null) {
    throw new GiphyError(
      'MISSING_API_KEY',
      'Missing Giphy API key. Set VITE_GIPHY_API_KEY or pass an API key.',
    );
  }

  return key;
}

function readMp4(images: Record<string, unknown>, rendition: string): string | undefined {
  const value = images[rendition];

  if (!isRecord(value)) {
    return undefined;
  }

  const mp4 = value.mp4;

  return typeof mp4 === 'string' && mp4.trim().length > 0 ? mp4 : undefined;
}

/**
 * Optional fallback for the rare case where the direct MP4 URL fails. It calls
 * the Giphy API once and should only be used when an API key is configured.
 */
export async function fetchGifMp4Url(
  giphyId: string,
  apiKey?: string,
): Promise<string> {
  const id = normalizeGiphyId(giphyId);
  const key = resolveApiKey(apiKey);
  const requestUrl = `${GIPHY_GIFS_ENDPOINT}/${encodeURIComponent(id)}?api_key=${encodeURIComponent(key)}`;

  let response: Response;

  try {
    response = await fetch(requestUrl, {
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new GiphyError('NETWORK_ERROR', 'Could not reach the Giphy API.');
  }

  if (response.status === 401) {
    throw new GiphyError(
      'UNAUTHORIZED',
      'Giphy rejected the API key (401).',
      401,
    );
  }

  if (response.status === 429) {
    throw new GiphyError(
      'RATE_LIMITED',
      'Giphy API rate limit exceeded (429).',
      429,
    );
  }

  if (!response.ok) {
    throw new GiphyError(
      'HTTP_ERROR',
      `Giphy API request failed with status ${response.status}.`,
      response.status,
    );
  }

  let payload: unknown;

  try {
    payload = await response.json();
  } catch {
    throw new GiphyError('INVALID_RESPONSE', 'Giphy API returned invalid JSON.');
  }

  const data = isRecord(payload) && isRecord(payload.data) ? payload.data : null;

  if (data === null) {
    throw new GiphyError(
      'INVALID_RESPONSE',
      'Giphy API response is missing GIF data.',
    );
  }

  const images = isRecord(data.images) ? data.images : null;

  if (images === null) {
    throw new GiphyError(
      'INVALID_RESPONSE',
      'Giphy API response is missing GIF images.',
    );
  }

  const mp4 =
    readMp4(images, 'fixed_height') ?? readMp4(images, 'downsized_small');

  if (mp4 === undefined) {
    throw new GiphyError(
      'MISSING_MP4',
      'Giphy GIF has no MP4 rendition (fixed_height or downsized_small).',
    );
  }

  return mp4;
}

/**
 * Resolves the next clip's direct MP4 URL ahead of time so the caller can warm
 * the browser cache. This never calls the Giphy API; invalid IDs resolve to null.
 */
export function prefetchGifMp4Url(giphyId: string): Promise<string | null> {
  try {
    return Promise.resolve(resolveGifMp4Url(giphyId));
  } catch {
    return Promise.resolve(null);
  }
}

/** Kept for callers that reset prefetch state between games. */
export function clearGifMp4Prefetch(): void {
  // Direct media URLs are stateless, so there is nothing to clear.
}
