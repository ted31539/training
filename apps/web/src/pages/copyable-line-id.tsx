import { useState } from 'react';

/** LINE 識別碼與複製按鈕；只用在未核准頁與教練端「更多」（見 05-architecture.md〈B4〉）。 */
export function CopyableLineId({ lineUserId }: { lineUserId: string }) {
  const [result, setResult] = useState('');
  const copy = () =>
    navigator.clipboard.writeText(lineUserId).then(
      () => setResult('已複製'),
      () => setResult('無法複製，請長按識別碼選取'),
    );
  return (
    <section>
      <p>
        LINE 識別碼：<code>{lineUserId}</code>
      </p>
      <button type="button" onClick={copy}>
        複製識別碼
      </button>
      <p role="status">{result}</p>
    </section>
  );
}
