/** 把登入、API client、版本檢查、查詢快取接在一起；整個 App 共用一份。 */
import type { Identity, MeResponse } from '@coach/shared';
import liff from '@line/liff';
import { QueryClient } from '@tanstack/react-query';
import { BUILD_ID } from './build-id.ts';
import { createActivity } from './lib/activity.ts';
import { type ApiRequest, createApiClient } from './lib/api-client.ts';
import { createAppVersion } from './lib/app-version.ts';
import { createAuth } from './lib/auth.ts';
import { identityKey } from './lib/identity.ts';
import { safeStorage } from './lib/safe-storage.ts';

const activity = createActivity(() => appVersion.onIdle());

export const appVersion = createAppVersion({
  buildId: BUILD_ID,
  // 每次使用才讀 sessionStorage：被封鎖時連讀取這個變數都會丟錯
  storage: {
    getItem: (key) => sessionStorage.getItem(key),
    setItem: (key, value) => sessionStorage.setItem(key, value),
  },
  reload: () => location.reload(),
  isBusy: () => activity.isActive() || ['init', 'loading', 'select'].includes(auth.getState().status),
  // 對話框、數字鍵盤、outbox、填寫中的表單出現後要一併加進條件
  isSafe: () => auth.getState().status === 'ready',
});

/** 重試由 API client 負責，TanStack Query 不再重試。 */
export const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

const send = createApiClient({
  fetch: (input, init) => fetch(input, init),
  currentSession: () => auth.currentSession(),
  canRelogin: () => auth.getState().status !== 'select',
  relogin: () => auth.relogin(),
  onLoginFailed: (error) => auth.fail(error),
  onServerBuild: appVersion.onServerBuild,
  sendDevNow: import.meta.env.VITE_APP_ENV === 'local',
});

/** 401 重新登入與重送都算在同一個進行中的動作裡。 */
export const request: ApiRequest = (path, options) => activity.track(() => send(path, options));

export const meQueryKey = (identity: Identity) => [...identityKey(identity), 'me'];

export async function fetchMe(): Promise<MeResponse> {
  const me = await request<MeResponse>('/me');
  appVersion.onMinClientBuild(me.minClientBuild);
  return me;
}

function credential() {
  // 建置時就決定走哪一條，正式打包不含開發登入
  if (import.meta.env.VITE_AUTH_MODE === 'dev') return { devUser: liff.getDecodedIDToken() };
  const idToken = liff.getIDToken();
  if (!idToken) throw new Error('LIFF 沒有提供 ID token');
  return { idToken };
}

export const auth = createAuth({
  liff,
  liffId: import.meta.env.VITE_LIFF_ID,
  credential,
  request,
  async fetchMe() {
    const me = await fetchMe();
    // 啟動時已經取過，畫面不必再取一次
    queryClient.setQueryData(meQueryKey(me.identity), me);
    return me;
  },
  track: activity.track,
  clearLocalData: () => queryClient.clear(),
  window: {
    location: window.location,
    history: window.history,
    localStorage: safeStorage(() => window.localStorage),
    sessionStorage: safeStorage(() => window.sessionStorage),
  },
});
