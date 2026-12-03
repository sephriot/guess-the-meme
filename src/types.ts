export type MemeDifficulty = 'easy' | 'medium' | 'hard';

export type MediaProvider = 'giphy' | 'local';

export interface MemeMedia {
  provider: MediaProvider;
  giphyId?: string;
  src?: string;
}

export interface Meme {
  id: string;
  name: string;
  aliases: string[];
  tags: string[];
  difficulty: MemeDifficulty;
  sfw: boolean;
  media: MemeMedia;
  kymUrl?: string;
  decoys?: string[];
}

export interface MemeDatabase {
  version: number;
  memes: Meme[];
}
