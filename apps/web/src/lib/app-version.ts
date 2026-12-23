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

export function createAppVersion({ buildId, storage, reload, isBusy, isSafe }: AppVersionDeps) {
  let serverBuild = buildId;
  /** 低於最低版本時，記下 `minClientBuild`。 */
  let requiredBuild: string | undefined;

  /** 同一個 build id 最多重新載入一次，避免一直拿到舊檔案時無限重載。回傳是否重新載入。 */
  function reloadOnce(reason: string): boolean {
    const key = `reloaded:${reason}`;
    try {
      if (storage.getItem(key)) return false;
      storage.setItem(key, '1');
    } catch {
      // 記不住已經重載過，就不能自動重載，否則會無限迴圈
      return false;
    }
    reload();
    return true;
  }

  /** `atForeground`：使用者剛離開過，不必再等畫面安全。 */
  function check(atForeground = false): void {
    if (isBusy()) return;
    if (serverBuild !== buildId) {
      // 低於最低版本時不等畫面安全（階段 6 起要先送完 outbox）
      if (requiredBuild || atForeground || isSafe()) reloadOnce(serverBuild);
    } else if (requiredBuild) {
      reloadOnce(requiredBuild);
    }
  }

  return {
    /** 每個 API 回應的 `X-Build-Id`。 */
    onServerBuild(id: string): void {
      serverBuild = id;
      check();
    },
    /** `/me` 的 `minClientBuild`。 */
    onMinClientBuild(min: string | null): void {
      const builtAt = /^\d{14}/.exec(buildId)?.[0];
      requiredBuild = min && builtAt && builtAt < min ? min : undefined;
      check();
    },
    /** 進行中的動作都結束後呼叫，補做先前延後的重新載入。 */
    onIdle: () => check(),
    onForeground: () => check(true),
    /** 動態載入的檔案不存在（多半是已部署新版）。回傳 false 代表重載過仍失敗，要顯示錯誤頁。 */
    onChunkError: (): boolean => reloadOnce(buildId),
  };
}
