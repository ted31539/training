/**
 * 本地開發與 e2e 用的假 LIFF（見 05-architecture.md〈B4. 登入與授權〉〈開發登入〉）。
 * `VITE_AUTH_MODE=dev` 時由 vite.config 的 alias 取代 `@line/liff`。測試身分讀 `localStorage.devUser`。
 */
import type { Liff } from '@line/liff';

/** 部署前檢查以這個字串確認正式打包沒有混入本檔（見 05-architecture.md〈測試後門的部署前檢查〉）。 */
const DEV_ONLY_MARKER = '__DEV_ONLY_MARKER__';

interface DevUser {
  sub: string;
  name: string;
  picture?: string;
}

const devUser = () => JSON.parse(localStorage.getItem('devUser') ?? 'null') as DevUser | null;

const liffMock = {
  init: async () => {},
  isLoggedIn: () => devUser() !== null,
  /** 與真的一樣會離開頁面再回來；沒有設定身分時用種子資料的教練 A。 */
  login: () => {
    localStorage.setItem('devUser', JSON.stringify({ sub: 'seed-coach-a', name: '教練 A' }));
    location.reload();
  },
  getIDToken: () => DEV_ONLY_MARKER,
  getDecodedIDToken: () => devUser(),
  isInClient: () => true,
  openWindow: ({ url }: { url: string }) => void window.open(url, '_blank', 'noopener'),
  shareTargetPicker: async () => ({ status: 'success' as const }),
} satisfies Partial<Record<keyof Liff, unknown>>;

export default liffMock;
