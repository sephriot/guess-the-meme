const GIPHY_GIFS_ENDPOINT = 'https://api.giphy.com/v1/gifs';
const PREFETCH_CACHE_LIMIT = 1;

const readyPrefetches = new Map<string, string>();
const pendingPrefetches = new Map<string, Promise<string | null>>();
let prefetchGeneration = 0;

export type GiphyErrorCode =
  | 'MISSING_ID'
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

function resolveGiphyId(giphyId: string): string {
  const id = typeof giphyId === 'string' ? giphyId.trim() : '';

  if (id.length === 0) {
    throw new GiphyError('MISSING_ID', 'Missing Giphy ID.');
  }

  return id;
}

function resolveApiKey(apiKey: string | undefined): string {
  const candidate =
    typeof apiKey === 'string'
      ? apiKey
      : typeof import.meta.env.VITE_GIPHY_API_KEY === 'string'
        ? import.meta.env.VITE_GIPHY_API_KEY
        : '';
  const key = candidate.trim();

  if (key.length === 0) {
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

export async function fetchGifMp4Url(
  giphyId: string,
  apiKey?: string,
): Promise<string> {
  const id = resolveGiphyId(giphyId);
  const prefetched = readyPrefetches.get(id);

  if (prefetched !== undefined) {
    readyPrefetches.delete(id);
    return prefetched;
  }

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

function rememberPrefetch(giphyId: string, url: string): void {
  readyPrefetches.delete(giphyId);
  readyPrefetches.set(giphyId, url);

  while (readyPrefetches.size > PREFETCH_CACHE_LIMIT) {
    const oldest = readyPrefetches.keys().next();

    if (oldest.done) {
      break;
    }

    readyPrefetches.delete(oldest.value);
  }
}

/**
 * Resolves the next clip's MP4 URL ahead of time. Failures are intentionally
 * swallowed: the normal load path reports them in the UI.
 */
export function prefetchGifMp4Url(
  giphyId: string,
  apiKey?: string,
): Promise<string | null> {
  const id = typeof giphyId === 'string' ? giphyId.trim() : '';

  if (id.length === 0) {
    return Promise.resolve(null);
  }

  const cached = readyPrefetches.get(id);

  if (cached !== undefined) {
    return Promise.resolve(cached);
  }

  const pending = pendingPrefetches.get(id);

  if (pending !== undefined) {
    return pending;
  }

  const generation = prefetchGeneration;
  const task = fetchGifMp4Url(id, apiKey)
    .then((url) => {
      if (generation !== prefetchGeneration) {
        return null;
      }

      rememberPrefetch(id, url);
      return url;
    })
    .catch(() => null)
    .finally(() => {
      if (generation === prefetchGeneration) {
        pendingPrefetches.delete(id);
      }
    });

  pendingPrefetches.set(id, task);

  return task;
}

export function clearGifMp4Prefetch(): void {
  prefetchGeneration += 1;
  readyPrefetches.clear();
  pendingPrefetches.clear();
}
