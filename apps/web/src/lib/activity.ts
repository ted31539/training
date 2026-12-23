/** 追蹤進行中的請求與登入動作，讓重新載入等它們全部結束。 */
export function createActivity(onIdle: () => void) {
  let running = 0;
  return {
    isActive: () => running > 0,
    /** 可以巢狀：登入動作包住它送出的請求，兩個請求之間才不會被當成已結束。 */
    async track<T>(run: () => Promise<T>): Promise<T> {
      running += 1;
      try {
        return await run();
      } finally {
        running -= 1;
        if (running === 0) onIdle();
      }
    },
  };
}
