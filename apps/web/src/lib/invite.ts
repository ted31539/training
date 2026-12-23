/** 網址上的邀請碼（見 05-architecture.md〈B4. 登入與授權〉〈邀請〉網址清除順序）。 */

const queryOf = (path: string) => new URLSearchParams(path.split('#')[0]!.replace(/^[^?]*/, ''));

/** 讀 `?invite=`；經 LINE 轉址時它會被包在 `liff.state` 裡。 */
export function readInvite(search: string): string | undefined {
  const params = new URLSearchParams(search);
  return params.get('invite') || queryOf(params.get('liff.state') ?? '').get('invite') || undefined;
}

/** 拿掉邀請碼與 `liff.state`，其他部分不變。 */
export function withoutInvite(href: string): string {
  const url = new URL(href);
  url.searchParams.delete('invite');
  url.searchParams.delete('liff.state');
  return url.pathname + url.search + url.hash;
}
