import { describe, expect, test } from 'vitest';
import { assertResettable } from '../../scripts/lib/db-safety.ts';

const url = (host: string, db: string) => `postgres://coach:coach@${host}:5432/${db}`;

describe('assertResettable', () => {
  test.each(['coach', 'coach_e2e', 'coach_test', 'test_1'])('允許本機的 %s', (db) => {
    expect(() => assertResettable('local', url('localhost', db))).not.toThrow();
  });
  test.each([undefined, '', 'staging', 'production'])('拒絕 DB_ENV=%s', (env) => {
    expect(() => assertResettable(env, url('localhost', 'coach'))).toThrow('DB_ENV');
  });
  test('拒絕其他資料庫名稱', () => {
    expect(() => assertResettable('local', url('localhost', 'neondb'))).toThrow('資料庫名稱');
  });
  test('拒絕遠端主機', () => {
    expect(() => assertResettable('local', url('db.example.com', 'coach'))).toThrow('不是本機');
  });
  test('拒絕以 query 參數改主機', () => {
    expect(() => assertResettable('local', `${url('localhost', 'coach')}?host=db.example.com`)).toThrow('query');
  });
});
