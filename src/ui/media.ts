import { fetchGifMp4Url } from '../data/giphy';
import { blurForTime } from '../game/scoring';
import type { Meme } from '../types';

export const MEDIA_LOAD_FALLBACK_MS = 3_000;
export const REDUCED_MOTION_BLUR_SCALE = 0.25;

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

export function blurCssForTime(elapsedMs: number, reducedMotion = false): string {
  const scale = reducedMotion ? REDUCED_MOTION_BLUR_SCALE : 1;
  const blurPx = Math.max(0, blurForTime(elapsedMs) * scale);

  return `blur(${blurPx.toFixed(2)}px)`;
}

export interface MountMemeMediaOptions {
  container: HTMLElement;
  meme: Meme;
  onReady: () => void;
}

export class MemeMediaPlayer {
  private readonly video: HTMLVideoElement;

  private readonly reducedMotion: boolean;

  private currentMemeId: string | null = null;

  private loadToken = 0;

  private fallbackTimer: ReturnType<typeof setTimeout> | null = null;

  private ready = false;

  private revealed = false;

  private onReady: (() => void) | null = null;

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
  }

  mount({ container, meme, onReady }: MountMemeMediaOptions): void {
    this.onReady = onReady;

    if (this.video.parentElement !== container) {
      container.appendChild(this.video);

      if (this.video.src !== '' && this.video.paused) {
        this.safePlay();
      }
    }

    this.loadingElement = container.querySelector<HTMLElement>('[data-media-loading]');
    this.setLoading(!this.ready);

    if (meme.id !== this.currentMemeId) {
      this.load(meme);
    }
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
    this.currentMemeId = null;
    this.loadToken += 1;
    this.clearFallback();
    this.ready = false;
    this.revealed = false;
    this.onReady = null;
    this.loadingElement = null;
    this.video.pause();
    this.video.removeAttribute('src');
    this.video.load();
    this.video.remove();
  }

  private load(meme: Meme): void {
    this.currentMemeId = meme.id;
    this.revealed = false;
    this.ready = false;
    this.clearFallback();
    this.setLoading(true);
    this.applyBlur(0);
    this.video.removeAttribute('src');
    this.video.load();

    const token = (this.loadToken += 1);

    this.video.addEventListener(
      'loadeddata',
      () => {
        if (token === this.loadToken) {
          this.markReady();
        }
      },
      { once: true },
    );

    this.fallbackTimer = setTimeout(() => {
      if (token === this.loadToken) {
        this.markReady();
      }
    }, MEDIA_LOAD_FALLBACK_MS);

    this.resolveSource(meme, token);
  }

  private resolveSource(meme: Meme, token: number): void {
    if (meme.media.provider === 'local' && typeof meme.media.src === 'string') {
      this.startPlayback(meme.media.src);
      return;
    }

    const giphyId = meme.media.giphyId;

    if (giphyId === undefined || giphyId.trim().length === 0) {
      return;
    }

    fetchGifMp4Url(giphyId)
      .then((url) => {
        if (token === this.loadToken) {
          this.startPlayback(url);
        }
      })
      .catch(() => {
        // The fallback timer still starts the round. M3.3 adds error cards.
      });
  }

  private startPlayback(src: string): void {
    this.video.src = src;
    this.video.load();
    this.safePlay();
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

  private markReady(): void {
    if (this.ready) {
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

  private clearFallback(): void {
    if (this.fallbackTimer !== null) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }
}

export function createMemeMediaPlayer(): MemeMediaPlayer {
  return new MemeMediaPlayer();
}
