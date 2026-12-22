import { PassThrough } from 'node:stream';
import { describe, expect, test } from 'vitest';
import { askSecret } from '../../scripts/lib/ask-secret.ts';

describe('askSecret', () => {
  test('印出問題、讀到內容，但不回顯', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    let printed = '';
    output.on('data', (chunk) => (printed += chunk));
    const secret = 'postgres://admin:topsecret@db.example.com/coach';

    const answer = askSecret('貼上連線字串：', input, output);
    input.write(`${secret}\r`);

    await expect(answer).resolves.toBe(secret);
    expect(printed).toContain('貼上連線字串：');
    expect(printed).not.toContain('topsecret');
  });
});
