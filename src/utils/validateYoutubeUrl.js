const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be'
]);

export function validateYoutubeUrl(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) {
      return false;
    }

    return YOUTUBE_HOSTS.has(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function validateYoutubeChannelUrl(value) {
  try {
    const url = new URL(value);
    if (!validateYoutubeUrl(value)) {
      return false;
    }

    if (url.hostname.toLowerCase().includes('youtu.be')) {
      return false;
    }

    const parts = url.pathname.split('/').filter(Boolean);
    return (
      parts.length > 0 &&
      (
        parts[0].startsWith('@') ||
        ['channel', 'c', 'user'].includes(parts[0])
      )
    );
  } catch {
    return false;
  }
}

export function isIndividualVideoUrl(value) {
  try {
    const url = new URL(value);
    return validateYoutubeUrl(value) && Boolean(url.searchParams.get('v'));
  } catch {
    return false;
  }
}

export function isHandleChannelUrl(value) {
  return typeof value === 'string' && value.includes('youtube.com/@');
}

export function isYoutubePlaylistUrl(value) {
  try {
    const url = new URL(value);
    return validateYoutubeUrl(value) && Boolean(url.searchParams.get('list'));
  } catch {
    return false;
  }
}

export function classifyYoutubeUrl(value) {
  if (!validateYoutubeUrl(value)) {
    return 'invalid';
  }

  if (isYoutubePlaylistUrl(value)) {
    return 'playlist';
  }

  if (isIndividualVideoUrl(value)) {
    return 'video';
  }

  if (isHandleChannelUrl(value) || validateYoutubeChannelUrl(value)) {
    return 'channel';
  }

  return 'invalid';
}
