/** 建置時的環境檢查（見 05-architecture.md〈B3〉變數表「前端建置變數」）。 */
export function assertBuildEnv(mode: string, env: Record<string, string | undefined>): void {
  if (env.VITE_APP_ENV !== 'local' && env.VITE_AUTH_MODE === 'dev') {
    throw new Error('VITE_AUTH_MODE=dev 只允許 VITE_APP_ENV=local');
  }
  if ((mode === 'staging' || mode === 'production') && env.VITE_APP_ENV !== mode) {
    throw new Error(`mode=${mode} 但 VITE_APP_ENV=${env.VITE_APP_ENV ?? '(未設定)'}`);
  }
}
