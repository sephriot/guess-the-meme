export const DEFAULT_MP_SERVER_URL =
  'https://guess-the-meme-rooms.sephriot.workers.dev';

/**
 * Prefer the build-time override, otherwise use the deployed room Worker.
 * A trailing slash is removed so paths can be appended safely.
 */
export function resolveMpServerUrl(value: string | undefined): string {
  const trimmed = value?.trim() ?? '';
  return (trimmed.length > 0 ? trimmed : DEFAULT_MP_SERVER_URL).replace(
    /\/+$/,
    '',
  );
}

export const MP_SERVER_URL = resolveMpServerUrl(
  import.meta.env.VITE_MP_SERVER_URL,
);
