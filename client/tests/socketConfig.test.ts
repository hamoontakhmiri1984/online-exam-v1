import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSocketConnectionConfig } from '../src/lib/socket';

test('production empty socket URL connects to the current HTTPS origin', () => {
  assert.deepEqual(
    resolveSocketConnectionConfig('', '/api', {
      hostname: 'exam.example.com',
      protocol: 'https:',
      origin: 'https://exam.example.com',
    }),
    {
      url: 'https://exam.example.com',
      path: '/socket.io',
    },
  );
});

test('production same-origin Socket.IO preserves a non-default port', () => {
  assert.deepEqual(
    resolveSocketConnectionConfig('', '/api', {
      hostname: 'localhost',
      protocol: 'https:',
      origin: 'https://localhost:8443',
    }),
    {
      url: 'https://localhost:8443',
      path: '/socket.io',
    },
  );
});

test('Codespaces local socket URL uses the isolated same-origin proxy', () => {
  assert.deepEqual(
    resolveSocketConnectionConfig(
      'http://localhost:4000',
      '/api',
      {
        hostname: 'quiet-river-5173.app.github.dev',
        protocol: 'https:',
        origin: 'https://quiet-river-5173.app.github.dev',
      },
    ),
    {
      url: '',
      path: '/__api/socket.io',
    },
  );
});

test('explicit external Socket.IO origins remain supported', () => {
  assert.deepEqual(
    resolveSocketConnectionConfig(
      'https://socket.example.com',
      '/api',
      {
        hostname: 'exam.example.com',
        protocol: 'https:',
        origin: 'https://exam.example.com',
      },
    ),
    {
      url: 'https://socket.example.com',
      path: '/socket.io',
    },
  );
});

test('local development keeps its configured backend origin', () => {
  assert.deepEqual(
    resolveSocketConnectionConfig(
      'http://localhost:4000',
      '/api',
      {
        hostname: 'localhost',
        protocol: 'http:',
        origin: 'http://localhost:5173',
      },
    ),
    {
      url: 'http://localhost:4000',
      path: '/socket.io',
    },
  );
});
