// Check a publisher's metadata without transferring the audio. A login or
// branded error document must never count as an available track.
export function hasMusicHeaders(response) {
  const types = (response.headers.get('content-type') || '').split(',').map(t => t.split(';')[0].trim());
  if (response.status !== 200 || !(Number(response.headers.get('content-length')) >= 16384)) return false;
  const media = /^(?:audio|video)\/[\w.+-]+$/i;
  if (!types.every(type => media.test(type) || /^application\/octet-stream$/i.test(type))) return false;
  if (types.some(type => media.test(type))) return true;
  // Some publishers use only a generic binary type, even for an MP3.
  return response.headers.get('accept-ranges') === 'bytes' && Boolean(response.url)
    && /\.(?:mp3|m4a|aac|flac|wav|ogg|mp4|webm)$/i.test(new URL(response.url).pathname);
}
