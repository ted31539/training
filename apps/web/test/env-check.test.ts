import { describe, expect, test } from 'vitest';
import { assertBuildEnv } from '../env-check.ts';

describe('assertBuildEnv', () => {
  test.each([
    ['development', { VITE_APP_ENV: 'local', VITE_AUTH_MODE: 'dev' }],
    ['tunnel', { VITE_APP_ENV: 'local', VITE_AUTH_MODE: 'line' }],
    ['staging', { VITE_APP_ENV: 'staging', VITE_AUTH_MODE: 'line' }],
    ['production', { VITE_APP_ENV: 'production', VITE_AUTH_MODE: 'line' }],
  ])('允許 %s', (mode, env) => {
    expect(() => assertBuildEnv(mode, env)).not.toThrow();
  });

  test.each([
    ['非 local 開 dev 登入', 'production', { VITE_APP_ENV: 'production', VITE_AUTH_MODE: 'dev' }],
    ['缺 VITE_APP_ENV 開 dev 登入', 'development', { VITE_AUTH_MODE: 'dev' }],
    ['production 配 local', 'production', { VITE_APP_ENV: 'local', VITE_AUTH_MODE: 'line' }],
    ['staging 缺 VITE_APP_ENV', 'staging', {}],
  ])('拒絕：%s', (_, mode, env) => {
    expect(() => assertBuildEnv(mode, env)).toThrow();
  });
});
