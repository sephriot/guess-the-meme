import {
  fetchGifMp4Url,
  GiphyError,
  hasGiphyApiKey,
  resolveGifMp4Url,
  type GiphyErrorCode,
} from '../data/giphy';
import { blurForTime } from '../game/scoring';
import type { Meme } from '../types';

export const MEDIA_LOAD_FALLBACK_MS = 8_000;
export const REDUCED_MOTION_BLUR_SCALE = 0.25;
export const MEDIA_SKIP_OPTION_ID = '__media_unavailable__';
const MP4_PRELOAD_TIMEOUT_MS = 10_000;

export type MediaErrorCode =
  | 'MISSING_API_KEY'
  | 'UNAUTHORIZED'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'MISSING_MEDIA'
  | 'LOAD_FAILED';

export interface MediaErrorInfo {
  code: MediaErrorCode;
  title: string;
  message: string;
  fallbackAvailable: boolean;
}

const MEDIA_ERROR_MESSAGES: Record<MediaErrorCode, string> = {
  MISSING_API_KEY: 'The Giphy API key is missing, so this clip cannot load.',
  UNAUTHORIZED: 'Giphy rejected the API key, so this clip cannot load.',
  RATE_LIMITED: "Giphy's rate limit was reached. This clip cannot load right now.",
  NETWORK_ERROR: 'Could not reach Giphy. Check your internet connection and try again.',
  MISSING_MEDIA: 'This meme has no playable clip configured.',
  LOAD_FAILED: 'This clip could not be loaded from Giphy.',
};

const GIPHY_ERROR_CODES: Record<GiphyErrorCode, MediaErrorCode> = {
  MISSING_API_KEY: 'MISSING_API_KEY',
  UNAUTHORIZED: 'UNAUTHORIZED',
  RATE_LIMITED: 'RATE_LIMITED',
  NETWORK_ERROR: 'NETWORK_ERROR',
  MISSING_ID: 'MISSING_MEDIA',
  INVALID_ID: 'MISSING_MEDIA',
  HTTP_ERROR: 'LOAD_FAILED',
  INVALID_RESPONSE: 'LOAD_FAILED',
  MISSING_MP4: 'LOAD_FAILED',
};

export function createMediaError(
  code: MediaErrorCode,
  fallbackAvailable = false,
): MediaErrorInfo {
  return {
    code,
    title: 'Clip unavailable',
    message: MEDIA_ERROR_MESSAGES[code],
    fallbackAvailable,
  };
}

export function mediaErrorFromGiphy(
  error: unknown,
  fallbackAvailable = false,
): MediaErrorInfo {
  const code = error instanceof GiphyError ? GIPHY_ERROR_CODES[error.code] : 'LOAD_FAILED';

  return createMediaError(code, fallbackAvailable);
}

export function hasLocalFallback(meme: Meme): boolean {
  return typeof meme.media.src === 'string' && meme.media.src.trim().length > 0;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }

  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

let preloadingVideo: HTMLVideoElement | null = null;
let preloadTimer: ReturnType<typeof setTimeout> | null = null;

/** Warms the browser cache for the next clip without playing it in the UI. */
export function warmMp4Cache(src: string): void {
  if (typeof document === 'undefined' || src.trim().length === 0) {
    return;
  }

  releaseMp4Preload();

  const video = document.createElement('video');
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');

  const finish = (): void => {
    video.removeEventListener('loadeddata', finish);
    video.removeEventListener('error', finish);

    if (preloadingVideo === video) {
      preloadingVideo = null;
    }

    if (preloadTimer !== null) {
      clearTimeout(preloadTimer);
      preloadTimer = null;
    }

    video.removeAttribute('src');
    video.load();
  };

  video.addEventListener('loadeddata', finish, { once: true });
  video.addEventListener('error', finish, { once: true });

  preloadingVideo = video;
  preloadTimer = setTimeout(finish, MP4_PRELOAD_TIMEOUT_MS);
  video.src = src;
  video.load();
}

export function releaseMp4Preload(): void {
  if (preloadTimer !== null) {
    clearTimeout(preloadTimer);
    preloadTimer = null;
  }

  if (preloadingVideo === null) {
    return;
  }

  const video = preloadingVideo;
  preloadingVideo = null;
  video.removeAttribute('src');
  video.load();
}

export function blurCssForTime(elapsedMs: number, reducedMotion = false): string {
  const scale = reducedMotion ? REDUCED_MOTION_BLUR_SCALE : 1;
  const blurPx = Math.max(0, blurForTime(elapsedMs) * scale);

  return `blur(${blurPx.toFixed(2)}px)`;
}

export interface MountMemeMediaOptions {
  container: HTMLElement;
  meme: Meme;
  onReady: () => void;
  onError?: (error: MediaErrorInfo) => void;
}

export class MemeMediaPlayer {
  private readonly video: HTMLVideoElement;

  private readonly reducedMotion: boolean;

  private currentMeme: Meme | null = null;

  private currentMemeId: string | null = null;

  private loadToken = 0;

  private fallbackTimer: ReturnType<typeof setTimeout> | null = null;

  private loadCleanup: (() => void) | null = null;

  private ready = false;

  private revealed = false;

  private errorReported = false;

  private usingFallback = false;

  private apiFallbackAttempted = false;

  private apiFallbackPending = false;

  private onReady: (() => void) | null = null;

  private onError: ((error: MediaErrorInfo) => void) | null = null;

  private loadingElement: HTMLElement | null = null;

  constructor() {
    this.reducedMotion = prefersReducedMotion();
    this.video = document.createElement('video');
    this.video.className = 'meme-stage__video';
    this.video.muted = true;
    this.video.loop = true;
    this.video.playsInline = true;
    this.video.autoplay = true;
    this.video.preload = 'auto';
    this.video.setAttribute('muted', '');
    this.video.setAttribute('loop', '');
    this.video.setAttribute('playsinline', '');
    this.video.setAttribute('autoplay', '');
    this.video.setAttribute('aria-label', 'Meme clip');

    this.video.addEventListener('error', () => {
      this.handlePlaybackError();
    });
  }

  mount({ container, meme, onReady, onError }: MountMemeMediaOptions): void {
    this.onReady = onReady;
    this.onError = onError ?? null;

    if (this.video.parentElement !== container) {
      container.appendChild(this.video);

      if (this.video.src !== '' && this.video.paused) {
        this.safePlay();
      }
    }

    this.loadingElement = container.querySelector<HTMLElement>('[data-media-loading]');

    if (meme.id !== this.currentMemeId) {
      this.load(meme);
      return;
    }

    if (!this.ready && !this.errorReported && this.hasReadyFrame()) {
      this.markReady();
      return;
    }

    this.setLoading(!this.ready);
  }

  setElapsed(elapsedMs: number): void {
    if (this.revealed) {
      return;
    }

    this.applyBlur(elapsedMs);
  }

  reveal(): void {
    this.revealed = true;
    this.video.style.filter = 'blur(0px)';
  }

  unmount(): void {
    this.currentMeme = null;
    this.currentMemeId = null;
    this.loadToken += 1;
    this.clearFallback();
    this.ready = false;
    this.revealed = false;
    this.errorReported = false;
    this.usingFallback = false;
    this.apiFallbackAttempted = false;
    this.apiFallbackPending = false;
    this.onReady = null;
    this.onError = null;
    this.loadingElement = null;
    this.video.pause();
    this.video.removeAttribute('src');
    this.video.load();
    this.video.remove();
  }

  useFallback(): boolean {
    const meme = this.currentMeme;
    const src = meme?.media.src;

    if (meme === null || typeof src !== 'string' || src.trim().length === 0) {
      return false;
    }

    this.usingFallback = true;
    this.errorReported = false;
    this.ready = false;
    this.revealed = false;
    this.apiFallbackPending = false;
    this.clearFallback();
    this.setLoading(true);
    this.applyBlur(0);

    const token = (this.loadToken += 1);
    this.watchLoad(token);
    this.startPlayback(src);

    return true;
  }

  private load(meme: Meme): void {
    this.currentMeme = meme;
    this.currentMemeId = meme.id;
    this.usingFallback = false;
    this.apiFallbackAttempted = false;
    this.apiFallbackPending = false;
    this.errorReported = false;
    this.revealed = false;
    this.ready = false;
    this.clearFallback();
    this.setLoading(true);
    this.applyBlur(0);
    this.video.removeAttribute('src');
    this.video.load();

    const token = (this.loadToken += 1);

    this.watchLoad(token);
    this.resolveSource(meme, token);
  }

  private watchLoad(token: number): void {
    this.clearLoadWatchers();

    const handleReady = (): void => {
      if (token === this.loadToken) {
        this.markReady();
      }
    };

    const events: Array<keyof HTMLMediaElementEventMap> = ['loadeddata', 'canplay', 'playing'];

    for (const eventName of events) {
      this.video.addEventListener(eventName, handleReady);
    }

    this.loadCleanup = () => {
      for (const eventName of events) {
        this.video.removeEventListener(eventName, handleReady);
      }
    };

    this.fallbackTimer = setTimeout(() => {
      this.handleSourceFailure(token);
    }, MEDIA_LOAD_FALLBACK_MS);

    if (this.hasReadyFrame()) {
      handleReady();
    }
  }

  private resolveSource(meme: Meme, token: number): void {
    const fallbackAvailable = hasLocalFallback(meme);

    if (meme.media.provider === 'local') {
      const src = meme.media.src;

      if (typeof src === 'string' && src.trim().length > 0) {
        this.startPlayback(src);
      } else {
        this.fail(createMediaError('MISSING_MEDIA'), token);
      }

      return;
    }

    const giphyId = meme.media.giphyId;

    if (giphyId === undefined || giphyId.trim().length === 0) {
      this.fail(createMediaError('MISSING_MEDIA', fallbackAvailable), token);
      return;
    }

    try {
      this.startPlayback(resolveGifMp4Url(giphyId));
    } catch (error: unknown) {
      this.fail(mediaErrorFromGiphy(error, fallbackAvailable), token);
    }
  }

  private startPlayback(src: string): void {
    this.video.src = src;
    this.video.load();
    this.safePlay();

    if (this.hasReadyFrame()) {
      this.markReady();
    }
  }

  private safePlay(): void {
    try {
      const result = this.video.play();

      if (result !== undefined) {
        void result.catch(() => undefined);
      }
    } catch {
      // Autoplay may be blocked; the clip is still loaded for the next attempt.
    }
  }

  private fail(error: MediaErrorInfo, token: number): void {
    if (token !== this.loadToken) {
      return;
    }

    this.reportError(error);
  }

  private handlePlaybackError(): void {
    const meme = this.currentMeme;
    const src = this.video.getAttribute('src');

    if (meme === null || src === null || src.length === 0) {
      return;
    }

    this.handleSourceFailure(this.loadToken);
  }

  /**
   * The direct MP4 URL is the primary source. Only when it fails do we try the
   * Giphy API (once, and only if a key is configured), then report an error.
   */
  private handleSourceFailure(token: number): void {
    const meme = this.currentMeme;

    if (
      token !== this.loadToken ||
      meme === null ||
      this.ready ||
      this.errorReported
    ) {
      return;
    }

    if (this.hasReadyFrame()) {
      this.markReady();
      return;
    }

    if (this.apiFallbackPending) {
      return;
    }

    const fallbackAvailable = !this.usingFallback && hasLocalFallback(meme);
    const giphyId = meme.media.giphyId;
    const canTryApi =
      !this.usingFallback &&
      meme.media.provider === 'giphy' &&
      !this.apiFallbackAttempted &&
      typeof giphyId === 'string' &&
      giphyId.trim().length > 0;

    if (canTryApi && giphyId !== undefined) {
      this.apiFallbackAttempted = true;

      if (!hasGiphyApiKey()) {
        this.reportError(createMediaError('MISSING_API_KEY', fallbackAvailable));
        return;
      }

      this.fetchApiFallback(giphyId, token, fallbackAvailable);
      return;
    }

    this.reportError(createMediaError('LOAD_FAILED', fallbackAvailable));
  }

  private fetchApiFallback(
    giphyId: string,
    token: number,
    fallbackAvailable: boolean,
  ): void {
    this.clearFallbackTimer();
    this.setLoading(true);
    this.apiFallbackPending = true;

    this.fallbackTimer = setTimeout(() => {
      this.apiFallbackPending = false;
      this.fail(createMediaError('LOAD_FAILED', fallbackAvailable), token);
    }, MEDIA_LOAD_FALLBACK_MS);

    fetchGifMp4Url(giphyId)
      .then((url) => {
        this.apiFallbackPending = false;

        if (token !== this.loadToken || this.errorReported) {
          return;
        }

        this.startPlayback(url);
      })
      .catch((error: unknown) => {
        this.apiFallbackPending = false;
        this.fail(mediaErrorFromGiphy(error, fallbackAvailable), token);
      });
  }

  private reportError(error: MediaErrorInfo): void {
    if (this.errorReported) {
      return;
    }

    this.errorReported = true;
    this.ready = false;
    this.clearFallback();
    this.setLoading(false);
    this.onError?.(error);
  }

  private markReady(): void {
    if (this.ready || this.errorReported) {
      return;
    }

    this.ready = true;
    this.clearFallback();
    this.setLoading(false);
    this.onReady?.();
  }

  private applyBlur(elapsedMs: number): void {
    this.video.style.filter = blurCssForTime(elapsedMs, this.reducedMotion);
  }

  private setLoading(loading: boolean): void {
    if (this.loadingElement !== null) {
      this.loadingElement.hidden = !loading;
    }
  }

  private hasReadyFrame(): boolean {
    return this.video.readyState >= 2;
  }

  private clearLoadWatchers(): void {
    this.clearFallbackTimer();

    if (this.loadCleanup !== null) {
      this.loadCleanup();
      this.loadCleanup = null;
    }
  }

  private clearFallbackTimer(): void {
    if (this.fallbackTimer !== null) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  private clearFallback(): void {
    this.clearLoadWatchers();
  }
}

export function createMemeMediaPlayer(): MemeMediaPlayer {
  return new MemeMediaPlayer();
}
