export function getYoutubeVideoKey(value) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();

    if (hostname === 'youtu.be' || hostname === 'www.youtu.be') {
      return url.pathname.split('/').filter(Boolean)[0] || url.href;
    }

    if (hostname.endsWith('youtube.com')) {
      const videoId = url.searchParams.get('v');
      if (videoId) {
        return videoId;
      }

      const parts = url.pathname.split('/').filter(Boolean);
      if (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') {
        return parts[1] || url.href;
      }
    }

    return url.href;
  } catch {
    return String(value || '').trim();
  }
}
