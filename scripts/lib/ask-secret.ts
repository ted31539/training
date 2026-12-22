import { Writable } from 'node:stream';
import { createInterface } from 'node:readline/promises';

/** 讀取機密輸入：只印問題，打字與貼上的內容不回顯，避免留在終端機的捲動紀錄。 */
export async function askSecret(
  question: string,
  input: NodeJS.ReadableStream = process.stdin,
  output: NodeJS.WritableStream = process.stdout,
): Promise<string> {
  // readline 的回顯都寫到 output，換成全部丟棄的 stream
  const muted = new Writable({ write: (_chunk, _encoding, done) => done() });
  const rl = createInterface({ input, output: muted, terminal: true, historySize: 0 });
  output.write(question);
  try {
    return await rl.question('');
  } finally {
    rl.close();
    output.write('\n');
  }
}
