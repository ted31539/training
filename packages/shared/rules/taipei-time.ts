/** 台北時間的日期計算。傳入與回傳都是 UTC 時間點，結果與執行環境的時區無關。 */

/** 半開區間：含 start、不含 end。 */
export interface TimeRange {
  start: Date;
  end: Date;
}

const todo = (): never => {
  throw new Error('未實作');
};

/** 該時間點所在的一週：台北時間週一 00:00 到下週一 00:00。 */
export const taipeiWeek: (at: Date) => TimeRange = todo;

/** 下週同一時間（台北時間 +7 天）。 */
export const sameTimeNextWeek: (at: Date) => Date = todo;

/** 該時間點屬於哪一期，格式 `YYYY-MM`（見 02-business-rules.md〈A5.1 期別〉）。 */
export const periodOf: (at: Date) => string = todo;

/** 一期的起訖：上月 5 日 00:00 到本月 5 日 00:00。 */
export const periodRange: (period: string) => TimeRange = todo;
