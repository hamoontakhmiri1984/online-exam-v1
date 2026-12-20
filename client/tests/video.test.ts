import test from 'node:test';
import assert from 'node:assert/strict';

import { toEmbedUrl } from '../src/utils/video';

test('toEmbedUrl normalizes supported HTTPS YouTube and Aparat links', () => {
  assert.equal(
    toEmbedUrl('https://youtube.com/watch?v=dQw4w9WgXcQ'),
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
  );
  assert.equal(
    toEmbedUrl('https://youtu.be/dQw4w9WgXcQ'),
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
  );
  assert.equal(
    toEmbedUrl('youtube.com/shorts/dQw4w9WgXcQ'),
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
  );
  assert.equal(
    toEmbedUrl('https://www.aparat.com/v/abc123'),
    'https://www.aparat.com/video/embed/abc123',
  );
});

test('toEmbedUrl rejects HTTP, unknown providers and lookalike hosts', () => {
  for (const url of [
    'http://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtube.com.attacker.example/watch?v=dQw4w9WgXcQ',
    'https://evil.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://aparat.com.attacker.example/v/abc123',
    'https://storage.example.com/lesson.mp4',
    'https://user@youtube.com/watch?v=dQw4w9WgXcQ',
    'javascript:alert(1)',
  ]) {
    assert.equal(toEmbedUrl(url), '', url);
  }
});
