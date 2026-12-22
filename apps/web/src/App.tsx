/** 階段 0 冒煙測試頁：確認前端載得到、`/api` 通得到。設計 token 與正式畫面在階段 1。 */
import { useEffect, useState } from 'react';

type Status = 'checking' | 'ok' | 'error';

const MESSAGES: Record<Status, string> = {
  checking: '檢查伺服器中…',
  ok: '伺服器連線正常',
  error: '無法連線到伺服器',
};

export function App() {
  const [status, setStatus] = useState<Status>('checking');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/healthz', { signal: controller.signal })
      .then((response) => setStatus(response.ok ? 'ok' : 'error'))
      .catch(() => {
        if (!controller.signal.aborted) setStatus('error');
      });
    return () => controller.abort();
  }, []);

  return (
    <main>
      <h1>教練紀錄</h1>
      <p role="status">{MESSAGES[status]}</p>
    </main>
  );
}
