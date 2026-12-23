import { useState } from 'react';
import { loginErrorMessage } from '../lib/api-client.ts';

/** 按鈕觸發的登入動作：執行中停用按鈕，失敗時顯示原因。 */
export function useAction<Args extends unknown[]>(action: (...args: Args) => Promise<void>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const run = async (...args: Args) => {
    setPending(true);
    setError(undefined);
    try {
      await action(...args);
    } catch (cause) {
      setError(loginErrorMessage(cause));
    } finally {
      setPending(false);
    }
  };
  return { run, pending, error };
}
