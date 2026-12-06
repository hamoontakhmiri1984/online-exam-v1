import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';

import { prisma } from '../src/lib/prisma';
import { unavailable } from './helpers/serviceGuard';

type IndexRow = {
  indexName: string;
  definition: string;
  predicate: string | null;
  isValid: boolean;
  isReady: boolean;
};

let dbAvailable = false;

before(async () => {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('db timeout')), 3000);
      }),
    ]);
    dbAvailable = true;
  } catch {
    dbAvailable = false;
  } finally {
    clearTimeout(timer);
  }
});

after(async () => {
  await prisma.$disconnect().catch(() => undefined);
});

test('high-concurrency indexes are present, valid and match their intended definitions', async (t) => {
  if (!dbAvailable) return unavailable(t, 'PostgreSQL در دسترس نیست');

  const indexes = await prisma.$queryRaw<IndexRow[]> `
    SELECT
      index_class.relname AS "indexName",
      pg_get_indexdef(index_class.oid) AS "definition",
      pg_get_expr(index_data.indpred, index_data.indrelid) AS "predicate",
      index_data.indisvalid AS "isValid",
      index_data.indisready AS "isReady"
    FROM pg_index AS index_data
    JOIN pg_class AS index_class
      ON index_class.oid = index_data.indexrelid
    JOIN pg_class AS table_class
      ON table_class.oid = index_data.indrelid
    JOIN pg_namespace AS table_schema
      ON table_schema.oid = table_class.relnamespace
    WHERE table_schema.nspname = current_schema()
      AND table_class.relname IN ('exam_attempts', 'notifications')
  `;

  const byName = new Map(indexes.map((index) => [index.indexName, index]));
  const expiryIndex = byName.get('exam_attempts_expiresAt_unfinished_idx');
  const notificationIndex = byName.get(
    'notifications_userId_createdAt_idx',
  );

  assert.ok(expiryIndex, 'partial expiry index must exist');
  assert.ok(notificationIndex, 'composite notification index must exist');

  for (const index of [expiryIndex, notificationIndex]) {
    assert.equal(index.isValid, true, index.indexName);
    assert.equal(index.isReady, true, index.indexName);
  }

  assert.match(expiryIndex.definition, /\("expiresAt"\)/);
  assert.match(expiryIndex.predicate ?? '', /"finishedAt"\s+IS NULL/i);
  assert.match(
    notificationIndex.definition,
    /\("userId", "createdAt"\)/,
  );

  assert.equal(
    byName.has('notifications_userId_idx'),
    false,
    'old single-column notification index should be replaced',
  );
  assert.equal(
    byName.has('exam_attempts_examId_idx'),
    false,
    'redundant examId-only index should be removed',
  );
  assert.ok(
    byName.has('exam_attempts_examId_studentId_key'),
    'unique examId/studentId index must remain',
  );
  assert.ok(
    byName.has('exam_attempts_studentId_idx'),
    'studentId-only lookup index must remain',
  );
});
