export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * 瀏覽器封鎖儲存空間時（連讀取 `window.localStorage` 都會丟錯）改存記憶體：
 * 仍能登入，只是關閉或重新整理後要再登入一次。
 */
export function safeStorage(open: () => KeyValueStorage): KeyValueStorage {
  const memory = new Map<string, string>();
  return {
    getItem(key) {
      // 記憶體有值代表上次寫入失敗，瀏覽器裡的是舊值
      const kept = memory.get(key);
      if (kept !== undefined) return kept;
      try {
        return open().getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        open().setItem(key, value);
        memory.delete(key);
      } catch {
        memory.set(key, value);
      }
    },
    removeItem(key) {
      memory.delete(key);
      try {
        open().removeItem(key);
      } catch {
        // 讀不到儲存空間，也就沒有東西要刪
      }
    },
  };
}
