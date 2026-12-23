/** 版本落差與重新載入（05-architecture.md〈B8. 斷線同步〉〈新版本〉〈chunk 載入失敗〉）。 */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { createAppVersion } from '../src/lib/app-version.ts';

const OLD = '20261201000000abc1234';
const NEW = '20261215000000def5678';

const stored = new Map<string, string>();
const storage = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => void stored.set(key, value),
};
const reload = vi.fn();
let safe = true;
let busy = false;
/** 重新建立＝模擬重新載入後的 App；sessionStorage 還在。 */
const start = (buildId = OLD) => createAppVersion({ buildId, storage, reload, isBusy: () => busy, isSafe: () => safe });

beforeEach(() => {
  stored.clear();
  reload.mockReset();
  safe = true;
  busy = false;
});

describe('X-Build-Id 不一致', () => {
  test('相同時不重新載入', () => {
    const version = start();
    version.onServerBuild(OLD);
    version.onForeground();
    expect(reload).not.toHaveBeenCalled();
  });

  test('不同且在安全時機：重新載入', () => {
    start().onServerBuild(NEW);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test('不安全時先不重新載入；變安全後的下一個回應才重新載入', () => {
    const version = start();
    safe = false;
    version.onServerBuild(NEW);
    expect(reload).not.toHaveBeenCalled();
    safe = true;
    version.onServerBuild(NEW);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test('不安全時，下次回到前景就重新載入', () => {
    const version = start();
    safe = false;
    version.onServerBuild(NEW);
    version.onForeground();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test('同一個 build id 最多自動重載 1 次；伺服器又換版才再重載', () => {
    start().onServerBuild(NEW);
    const reloaded = start();
    reloaded.onServerBuild(NEW);
    reloaded.onForeground();
    expect(reload).toHaveBeenCalledTimes(1);
    reloaded.onServerBuild('20261220000000aaaaaaa');
    expect(reload).toHaveBeenCalledTimes(2);
  });
});

describe('minClientBuild', () => {
  test.each([
    ['null 不限制', OLD, null, 0],
    ['比最低版本舊', OLD, '20261210000000', 1],
    ['剛好等於最低版本', OLD, '20261201000000', 0],
    ['比最低版本新', NEW, '20261210000000', 0],
    ['本地的 dev 不比較', 'dev', '20261210000000', 0],
  ])('%s', (_, buildId, min, times) => {
    start(buildId).onMinClientBuild(min);
    expect(reload).toHaveBeenCalledTimes(times);
  });

  test('重載後仍太舊時不會一直重載', () => {
    start().onMinClientBuild('20261210000000');
    start().onMinClientBuild('20261210000000');
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('有動作進行中', () => {
  test.each<[string, (version: ReturnType<typeof start>) => void]>([
    ['X-Build-Id 不同', (version) => version.onServerBuild(NEW)],
    ['回到前景', (version) => (version.onServerBuild(NEW), version.onForeground())],
    ['低於 minClientBuild', (version) => version.onMinClientBuild('20261210000000')],
  ])('%s：先不重新載入，動作結束後補做一次', (_, trigger) => {
    const version = start();
    busy = true;
    trigger(version);
    version.onIdle();
    expect(reload).not.toHaveBeenCalled();
    busy = false;
    version.onIdle();
    version.onIdle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test('動作結束但畫面不安全（例：對話框開著）：仍不重新載入', () => {
    const version = start();
    safe = false;
    version.onServerBuild(NEW);
    version.onIdle();
    expect(reload).not.toHaveBeenCalled();
  });
});

test('瀏覽器封鎖 sessionStorage：記不住重載過，所以一次都不自動重載', () => {
  const blocked = () => {
    throw new DOMException('blocked', 'SecurityError');
  };
  const version = createAppVersion({
    buildId: OLD,
    storage: { getItem: blocked, setItem: blocked },
    reload,
    isBusy: () => false,
    isSafe: () => true,
  });
  version.onServerBuild(NEW);
  expect(version.onChunkError()).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});

test('chunk 載入失敗：重新載入一次，仍失敗就回 false', () => {
  expect(start().onChunkError()).toBe(true);
  expect(start().onChunkError()).toBe(false);
  expect(reload).toHaveBeenCalledTimes(1);
});
