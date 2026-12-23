/** 前後端共用的型別與驗證。業務規則放 `rules/`（階段 3 起）。 */
export type AppEnv = 'local' | 'staging' | 'production';
export type AuthMode = 'dev' | 'line';
export * from './auth.ts';
export * from '../rules/taipei-time.ts';
