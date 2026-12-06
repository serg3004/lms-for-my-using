import { audioContentSchema, vttCueText } from './longread-media.js';
import { describe, expect, it } from 'vitest';
import { canonicalVideoUrl, resolveEmbedUrl, embedUrl, videoContentSchema, embedContentSchema } from './longread-media.js';

describe('longread media source boundaries', () => {
  it.each([
    ['https://youtu.be/abcdefghijk?t=12', 'youtube', 'abcdefghijk'],
    ['https://www.youtube.com/watch?v=abcdefghijk&origin=https://evil.example', 'youtube', 'abcdefghijk'],
    ['https://www.youtube-nocookie.com/embed/abcdefghijk?autoplay=1', 'youtube', 'abcdefghijk'],
    ['https://vimeo.com/123456789', 'vimeo', '123456789'],
    ['https://player.vimeo.com/video/123456789?autoplay=1', 'vimeo', '123456789'],
    ['https://rutube.ru/video/0123456789abcdef0123456789abcdef/?r=wd', 'rutube', '0123456789abcdef0123456789abcdef'],
    ['https://rutube.ru/play/embed/0123456789abcdef0123456789abcdef', 'rutube', '0123456789abcdef0123456789abcdef'],
  ])('reduces %s to a provider/video identity', (input, provider, videoId) => {
    expect(resolveEmbedUrl(input)).toEqual({ provider, videoId });
    expect(embedUrl(resolveEmbedUrl(input)!)).not.toContain('?');
  });
  it.each(['javascript:alert(1)', 'data:text/html,hi', 'http://youtube.com/watch?v=abcdefghijk', '//youtube.com/embed/abcdefghijk', 'https://youtube.com.evil.example/embed/abcdefghijk', 'https://youtube.com@evil.example/embed/abcdefghijk', 'https://evil.example/video/12345', 'https://www.youtube.com:444/embed/abcdefghijk', 'https://vimeo.com/123/extra', 'https://youtu.be/abcdefghijk/extra'])('rejects an untrusted embedded source: %s', (input) => expect(resolveEmbedUrl(input)).toBeNull());
  it('only accepts public HTTPS direct video URLs, without credentials or executable schemes', () => {
    expect(canonicalVideoUrl('https://media.example.com/demo.MP4?token=example#position')).toBe('https://media.example.com/demo.MP4?token=example');
    for (const value of ['http://media.example.com/a.mp4', 'https://localhost/a.mp4', 'https://127.0.0.1/a.mp4', 'https://[::1]/a.mp4', 'https://0x7f000001/a.mp4', 'https://service.internal/a.mp4', 'https://user:pass@example.com/a.mp4', 'https://example.com:3000/a.mp4', 'javascript:alert(1)', 'https://example.com/embed/abc', 'https://example.com/a.mp4<script>']) expect(canonicalVideoUrl(value)).toBeNull();
  });
  it('strict block schemas cannot smuggle HTML, a free iframe URL or a file into the wrong source shape', () => {
    expect(embedContentSchema.safeParse({ source: { provider: 'youtube', videoId: 'abcdefghijk', srcdoc: '<script>1</script>' } }).success).toBe(false);
    expect(videoContentSchema.safeParse({ source: 'file', fileId: null, url: 'https://evil.example/a.mp4' }).success).toBe(false);
    expect(videoContentSchema.safeParse({ source: 'url', url: 'https://media.example.com/a.mp4#fragment' })).toMatchObject({ success: true, data: { url: 'https://media.example.com/a.mp4', poster: null, width: 100 } });
  });
});

it('preserves legacy media and accepts only WebVTT with readable cues', () => {
  const audio = { fileId: null, caption: '' };
  expect(audioContentSchema.parse(audio)).toEqual(audio);
  const text = 'WEBVTT\r\n\r\nNOTE a comment\r\n\r\n1\r\n00:00:01.000 --> 00:00:02.000\r\n<v Speaker>First &amp; second cues</v>';
  expect(audioContentSchema.parse({ ...audio, transcript: { kind: 'vtt', text } }).transcript?.text).toBe(text);
  expect(vttCueText(text)).toBe('First & second cues');
  expect(audioContentSchema.safeParse({ ...audio, transcript: { kind: 'vtt', text: 'WEBVTT\n\nNOTE a comment' } }).success).toBe(false);
});
