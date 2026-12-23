import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { assertBuildEnv } from './env-check.ts';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, 'VITE_');
  assertBuildEnv(mode, env);
  // 開發登入（assertBuildEnv 已確認只在本地）：以假 LIFF 取代 LINE SDK
  const alias: Record<string, string> =
    env.VITE_AUTH_MODE === 'dev' ? { '@line/liff': join(import.meta.dirname, 'src/lib/liff.mock.ts') } : {};
  return {
    plugins: [react()],
    resolve: { alias },
    // 部署時（階段 5）由環境變數帶入，與 Worker 用同一個值
    define: { __BUILD_ID__: JSON.stringify(process.env.BUILD_ID ?? 'dev') },
    server: {
      // 本地與正式一樣同網域：前端一律呼叫相對路徑 /api
      proxy: {
        '/api': {
          target: `http://localhost:${process.env.API_PORT ?? '8787'}`,
          // 保留原本的 Host：後端靠它限制開發登入只能從本機使用（字串寫法會改成 localhost）
          changeOrigin: false,
        },
      },
    },
  };
});
