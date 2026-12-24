const RESETTABLE_ENVS = ['local', 'e2e', 'test'];
const RESETTABLE_DB = /^(coach|coach_e2e|coach_test|test_\w+)$/;
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/** 連線字串必須指向本機且不帶 query 參數，否則丟錯。錯誤訊息不得帶連線字串（含密碼）。 */
export function assertLocalUrl(url: string, action = '拒絕連線'): void {
  if (!URL.canParse(url)) {
    throw new Error(`${action}：連線字串格式錯誤`);
  }
  const parsed = new URL(url);
  // pg 會讓 query 參數覆蓋網址上的主機、資料庫
  if (parsed.search !== '') {
    throw new Error(`${action}：連線字串不得帶 query 參數`);
  }
  if (!LOCAL_HOSTS.includes(parsed.hostname)) {
    throw new Error(`${action}：主機 ${parsed.hostname} 不是本機`);
  }
}

/** 不符合安全條件就丟錯。db:reset、e2e 與整合測試的 TRUNCATE 共用。 */
export function assertResettable(dbEnv: string | undefined, url: string): void {
  if (!dbEnv || !RESETTABLE_ENVS.includes(dbEnv)) {
    throw new Error(`拒絕重設資料庫：DB_ENV=${dbEnv ?? '(未設定)'} 不在 ${RESETTABLE_ENVS.join('／')}`);
  }
  const parsed = new URL(url);
  const database = decodeURIComponent(parsed.pathname.slice(1));
  if (!RESETTABLE_DB.test(database)) {
    throw new Error(`拒絕重設資料庫：資料庫名稱 ${database} 不在允許清單`);
  }
  assertLocalUrl(url, '拒絕重設資料庫');
}
