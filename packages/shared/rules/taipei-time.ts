/** 台北時間的日期計算。傳入與回傳都是 UTC 時間點，結果與執行環境的時區無關。 */

/** 半開區間：含 start、不含 end。 */
export interface TimeRange {
  start: Date;
  end: Date;
}

/** 台灣固定 UTC+8，沒有日光節約時間。 */
const OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** 每期從 5 日開始。 */
const PERIOD_START_DAY = 5;

/** 平移 8 小時後，用 getUTC* 讀到的就是台北的年月日。 */
const toTaipei = (at: Date) => new Date(at.getTime() + OFFSET_MS);

/** 台北某日 00:00 的 UTC 時間點；month 從 0 開始，超出範圍會自動進位。 */
const taipeiMidnight = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month, day) - OFFSET_MS);

/** 該時間點所在的一週：台北時間週一 00:00 到下週一 00:00。 */
export function taipeiWeek(at: Date): TimeRange {
  const local = toTaipei(at);
  const daysSinceMonday = (local.getUTCDay() + 6) % 7;
  const start = taipeiMidnight(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - daysSinceMonday);
  return { start, end: sameTimeNextWeek(start) };
}

/** 下週同一時間（台北時間 +7 天）。 */
export const sameTimeNextWeek = (at: Date): Date => new Date(at.getTime() + 7 * DAY_MS);

/** 該時間點屬於哪一期，格式 `YYYY-MM`（見 02-business-rules.md〈A5.1 期別〉）。 */
export function periodOf(at: Date): string {
  const local = toTaipei(at);
  // 5 日起算下個月的期別
  const months = local.getUTCDate() < PERIOD_START_DAY ? 0 : 1;
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + months)).toISOString().slice(0, 7);
}

/** 一期的起訖：上月 5 日 00:00 到本月 5 日 00:00。 */
export function periodRange(period: string): TimeRange {
  const [year, month] = period.split('-').map(Number) as [number, number];
  return {
    start: taipeiMidnight(year, month - 2, PERIOD_START_DAY),
    end: taipeiMidnight(year, month - 1, PERIOD_START_DAY),
  };
}
