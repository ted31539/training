/** 前端版本落差與重新載入（見 05-architecture.md〈B8. 斷線同步〉〈新版本〉〈chunk 載入失敗〉）。 */

export interface AppVersionDeps {
  /** 前端的 build id：`YYYYMMDDHHmmss`＋commit 短 SHA；本地是 `dev`。 */
  buildId: string;
  storage: Pick<Storage, 'getItem' | 'setItem'>;
  reload(): void;
  /** 有請求或登入動作進行中：任何情況都不可重新載入。 */
  isBusy(): boolean;
  /** 現在重新載入不會遺失使用者正在做的事。 */
  isSafe(): boolean;
}

export type AppVersion = ReturnType<typeof createAppVersion>;

export function createAppVersion({ buildId, storage, reload, isSafe }: AppVersionDeps) {
  let serverBuild = buildId;

  /** 同一個 build id 最多重新載入一次，避免一直拿到舊檔案時無限重載。回傳是否重新載入。 */
  function reloadOnce(reason: string): boolean {
    const key = `reloaded:${reason}`;
    if (storage.getItem(key)) return false;
    storage.setItem(key, '1');
    reload();
    return true;
  }

  return {
    /** 每個 API 回應的 `X-Build-Id`。 */
    onServerBuild(id: string): void {
      serverBuild = id;
      if (id !== buildId && isSafe()) reloadOnce(id);
    },
    /** `/me` 的 `minClientBuild`；低於最低版本時不等安全時機（階段 6 起要先送完 outbox）。 */
    onMinClientBuild(min: string | null): void {
      const builtAt = /^\d{14}/.exec(buildId)?.[0];
      if (min && builtAt && builtAt < min) reloadOnce(serverBuild === buildId ? min : serverBuild);
    },
    /** 進行中的動作都結束後呼叫，補做先前延後的重新載入。 */
    onIdle(): void {},
    /** 回到前景：使用者剛離開過，這時重新載入影響最小。 */
    onForeground(): void {
      if (serverBuild !== buildId) reloadOnce(serverBuild);
    },
    /** 動態載入的檔案不存在（多半是已部署新版）。回傳 false 代表重載過仍失敗，要顯示錯誤頁。 */
    onChunkError: (): boolean => reloadOnce(buildId),
  };
}
