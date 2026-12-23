import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { appVersion, auth } from './app-services.ts';
import './index.css';

// 重新載入過仍失敗時不攔截，讓錯誤傳到 ErrorBoundary
window.addEventListener('vite:preloadError', (event) => {
  if (appVersion.onChunkError()) event.preventDefault();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') appVersion.onForeground();
});

void auth.init();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
