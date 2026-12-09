// The video id from a YouTube link (watch, youtu.be, live, embed, shorts) or an id.
export function youtubeId(input: string) {
  const text = input.trim();
  if (/^[\w-]{11}$/.test(text)) return text;
  const match = text.match(/(?:v=|youtu\.be\/|\/live\/|\/embed\/|\/shorts\/)([\w-]{11})/);
  return match?.[1] ?? null;
}
