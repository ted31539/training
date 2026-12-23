/** 前端版本落差與重新載入（見 05-architecture.md〈B8. 斷線同步〉〈新版本〉〈chunk 載入失敗〉）。 */

export interface AppVersionDeps {
  /** 前端的 build id：`YYYYMMDDHHmmss`＋commit 短 SHA；本地是 `dev`。 */
  buildId: string;
  storage: Pick<Storage, 'getItem' | 'setItem'>;
  reload(): void;
  /** 現在重新載入不會遺失使用者正在做的事。 */
  isSafe(): boolean;
}

export interface AppVersion {
  onServerBuild(serverBuild: string): void;
  onMinClientBuild(minClientBuild: string | null): void;
  onForeground(): void;
  /** 回傳是否已重新載入；false 代表重載過仍失敗，要顯示錯誤頁。 */
  onChunkError(): boolean;
}

export function createAppVersion(deps: AppVersionDeps): AppVersion {
  void deps;
  const todo = () => {
    throw new Error('未實作');
  };
  return { onServerBuild: todo, onMinClientBuild: todo, onForeground: todo, onChunkError: todo };
}
