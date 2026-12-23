import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { assertBuildEnv } from './env-check.ts';

export default defineConfig(({ mode }) => {
  assertBuildEnv(mode, loadEnv(mode, import.meta.dirname, 'VITE_'));
  return {
    plugins: [react()],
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
