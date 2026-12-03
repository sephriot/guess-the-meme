import rawMemeDatabase from '../../data/memes.json';
import type { Meme, MemeDifficulty, MemeMedia, MediaProvider } from '../types';

const DIFFICULTIES: readonly MemeDifficulty[] = ['easy', 'medium', 'hard'];
const PROVIDERS: readonly MediaProvider[] = ['giphy', 'local'];

type Warn = (message: string) => void;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function readStringArray(
  value: unknown,
  field: string,
  id: string,
  warn: Warn,
): string[] | null {
  if (value === undefined) {
    return [];
  }

  if (!isStringArray(value)) {
    warn(`[loadMemes] Skipping meme "${id}": "${field}" must be an array of strings.`);
    return null;
  }

  return [...value];
}

function parseMedia(value: unknown, id: string, warn: Warn): MemeMedia | null {
  if (!isRecord(value)) {
    warn(`[loadMemes] Skipping meme "${id}": missing or invalid media.`);
    return null;
  }

  const { provider } = value;

  if (typeof provider !== 'string' || !PROVIDERS.includes(provider as MediaProvider)) {
    warn(`[loadMemes] Skipping meme "${id}": unsupported media provider.`);
    return null;
  }

  const media: MemeMedia = { provider: provider as MediaProvider };

  if (value.giphyId !== undefined) {
    if (!isNonEmptyString(value.giphyId)) {
      warn(`[loadMemes] Skipping meme "${id}": "giphyId" must be a non-empty string.`);
      return null;
    }
    media.giphyId = value.giphyId.trim();
  }

  if (value.src !== undefined) {
    if (!isNonEmptyString(value.src)) {
      warn(`[loadMemes] Skipping meme "${id}": "src" must be a non-empty string.`);
      return null;
    }
    media.src = value.src.trim();
  }

  return media;
}

function parseMeme(value: unknown, index: number, warn: Warn): Meme | null {
  if (!isRecord(value)) {
    warn(`[loadMemes] Skipping entry at index ${index}: expected an object.`);
    return null;
  }

  if (!isNonEmptyString(value.id)) {
    warn(`[loadMemes] Skipping entry at index ${index}: missing id.`);
    return null;
  }

  const id = value.id.trim();

  if (!isNonEmptyString(value.name)) {
    warn(`[loadMemes] Skipping meme "${id}": missing name.`);
    return null;
  }

  if (value.sfw !== true) {
    warn(`[loadMemes] Skipping meme "${id}": not SFW.`);
    return null;
  }

  if (
    typeof value.difficulty !== 'string' ||
    !DIFFICULTIES.includes(value.difficulty as MemeDifficulty)
  ) {
    warn(`[loadMemes] Skipping meme "${id}": invalid difficulty.`);
    return null;
  }

  const aliases = readStringArray(value.aliases, 'aliases', id, warn);
  if (aliases === null) {
    return null;
  }

  const tags = readStringArray(value.tags, 'tags', id, warn);
  if (tags === null) {
    return null;
  }

  const media = parseMedia(value.media, id, warn);
  if (media === null) {
    return null;
  }

  const meme: Meme = {
    id,
    name: value.name.trim(),
    aliases,
    tags,
    difficulty: value.difficulty as MemeDifficulty,
    sfw: true,
    media,
  };

  if (value.kymUrl !== undefined) {
    if (!isNonEmptyString(value.kymUrl)) {
      warn(`[loadMemes] Skipping meme "${id}": "kymUrl" must be a non-empty string.`);
      return null;
    }
    meme.kymUrl = value.kymUrl.trim();
  }

  if (value.decoys !== undefined) {
    if (!isStringArray(value.decoys)) {
      warn(`[loadMemes] Skipping meme "${id}": "decoys" must be an array of strings.`);
      return null;
    }
    meme.decoys = [...value.decoys];
  }

  return meme;
}

export function loadMemes(
  raw: unknown = rawMemeDatabase,
  warn: Warn = (message) => console.warn(message),
): Meme[] {
  const entries = Array.isArray(raw)
    ? raw
    : isRecord(raw) && Array.isArray(raw.memes)
      ? raw.memes
      : null;

  if (entries === null) {
    throw new Error('[loadMemes] Invalid meme database: expected a "memes" array.');
  }

  const seenIds = new Set<string>();

  entries.forEach((entry) => {
    if (!isRecord(entry) || !isNonEmptyString(entry.id)) {
      return;
    }

    const id = entry.id.trim();

    if (seenIds.has(id)) {
      throw new Error(`[loadMemes] Duplicate meme id: "${id}".`);
    }

    seenIds.add(id);
  });

  return entries.reduce<Meme[]>((loaded, entry, index) => {
    const meme = parseMeme(entry, index, warn);

    if (meme !== null) {
      loaded.push(meme);
    }

    return loaded;
  }, []);
}

export const memes: Meme[] = loadMemes();

export function getMemeById(id: string): Meme | undefined {
  return memes.find((meme) => meme.id === id);
}

export default memes;
