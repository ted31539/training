/** 台北時間工具（07-test-plan.md〈前端純邏輯單元測試（Vitest）〉）：在不同時區執行結果都要相同。 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { periodOf, periodRange, sameTimeNextWeek, taipeiWeek } from './taipei-time.ts';

/** 台北時間 → UTC 時間點。 */
const taipei = (text: string) => new Date(`${text}+08:00`);

describe.each(['UTC', 'Asia/Taipei', 'America/New_York'])('執行環境時區 %s', (zone) => {
  beforeEach(() => {
    vi.stubEnv('TZ', zone);
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);
  });
  afterEach(() => vi.unstubAllEnvs());

  test.each([
    ['週一 00:00（一週的第一刻）', '2026-12-21T00:00:00'],
    ['週一早上（UTC 還是週日）', '2026-12-21T07:59:59'],
    ['週三', '2026-12-23T12:00:00'],
    ['週日 23:59:59.999（一週的最後一刻）', '2026-12-27T23:59:59.999'],
  ])('週檢視邊界：%s 屬於 12/21～12/27', (_, at) => {
    expect(taipeiWeek(taipei(at))).toEqual({
      start: taipei('2026-12-21T00:00:00'),
      end: taipei('2026-12-28T00:00:00'),
    });
  });

  test('週檢視邊界：週日與下週一差一毫秒就換一週，跨年也連續', () => {
    expect(taipeiWeek(taipei('2026-12-20T23:59:59.999')).end).toEqual(taipei('2026-12-21T00:00:00'));
    expect(taipeiWeek(taipei('2027-01-01T09:00:00'))).toEqual({
      start: taipei('2026-12-28T00:00:00'),
      end: taipei('2027-01-04T00:00:00'),
    });
  });

  test('下週同一時間：跨月、跨年仍是台北同一時刻', () => {
    expect(sameTimeNextWeek(taipei('2026-12-22T19:30:00'))).toEqual(taipei('2026-12-29T19:30:00'));
    expect(sameTimeNextWeek(taipei('2026-12-31T06:00:00'))).toEqual(taipei('2027-01-07T06:00:00'));
    // 美國日光節約時間切換的那一週，也不能差一小時
    expect(sameTimeNextWeek(taipei('2026-10-28T19:30:00'))).toEqual(taipei('2026-11-04T19:30:00'));
  });

  test.each([
    ['2026-12-04T23:59:59.999', '2026-12'],
    ['2026-12-05T00:00:00', '2027-01'],
    ['2026-11-05T00:00:00', '2026-12'],
    ['2026-11-04T23:59:59.999', '2026-11'],
    ['2027-01-04T12:00:00', '2027-01'],
  ])('期別：台北 %s 屬於 %s', (at, period) => {
    expect(periodOf(taipei(at))).toBe(period);
  });

  test('期別的起訖：12 月期＝11/5～12/4，1 月期跨年', () => {
    expect(periodRange('2026-12')).toEqual({
      start: taipei('2026-11-05T00:00:00'),
      end: taipei('2026-12-05T00:00:00'),
    });
    expect(periodRange('2027-01')).toEqual({
      start: taipei('2026-12-05T00:00:00'),
      end: taipei('2027-01-05T00:00:00'),
    });
  });
});
