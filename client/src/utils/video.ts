const youtubeHosts = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
]);
const aparatHosts = new Set(['aparat.com', 'www.aparat.com']);

export function toEmbedUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';

  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const parsed = new URL(withScheme);
    const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');

    if (
      parsed.protocol !== 'https:' ||
      parsed.username ||
      parsed.password ||
      parsed.port
    ) {
      return '';
    }

    if (youtubeHosts.has(hostname)) {
      const id =
        hostname === 'youtu.be'
          ? parsed.pathname.match(/^\/([\w-]+)\/?$/)?.[1]
          : parsed.pathname === '/watch'
            ? parsed.searchParams.get('v')
            : parsed.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]+)\/?$/)?.[1];

      return id && /^[\w-]{1,128}$/.test(id)
        ? `https://www.youtube.com/embed/${id}`
        : '';
    }

    if (aparatHosts.has(hostname)) {
      const id = parsed.pathname.match(/^\/(?:v|video)\/([\w-]+)\/?$/)?.[1];
      return id ? `https://www.aparat.com/video/embed/${id}` : '';
    }
  } catch {
    return '';
  }

  return '';
}
