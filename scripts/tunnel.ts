/**
 * 真機 LINE 測試（骨架，尚未實測）。由使用者本人執行：會讀 ~/.config/coach/local-secrets.env。
 * 流程見 05-architecture.md〈B3〉〈環境〉。
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { readEnvFile } from './lib/env-file.ts';

const root = join(import.meta.dirname, '..');
const port = 8787;
const children: ChildProcess[] = [];

function required(path: string, key: string): string {
  const value = readEnvFile(path)?.[key];
  if (!value) throw new Error(`缺少 ${key}（${path}）`);
  return value;
}

process.on('exit', () => {
  for (const child of children) child.kill('SIGTERM');
});
process.on('SIGINT', () => process.exit(130));
process.on('SIGTERM', () => process.exit(143));

async function checkHealth(): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt++) {
    const response = await fetch(`http://localhost:${port}/api/healthz`).catch(() => undefined);
    if (response?.ok) {
      const body = (await response.json()) as { varsProfile?: string; authMode?: string };
      if (body.varsProfile !== 'tunnel' || body.authMode !== 'line') {
        throw new Error(`healthz 不是 tunnel／line 設定，中止：${JSON.stringify(body)}`);
      }
      return;
    }
    await sleep(500);
  }
  throw new Error('wrangler dev 沒有在時間內啟動');
}

function startTunnel(): Promise<string> {
  const child = spawn('cloudflared', ['tunnel', '--url', `http://localhost:${port}`], {
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  children.push(child);
  return new Promise((resolve, reject) => {
    let output = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      output += chunk.toString();
      const url = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(output)?.[0];
      if (url) resolve(url);
    });
    child.on('error', reject);
    child.on('exit', (code) => reject(new Error(`cloudflared 結束（${code}）`)));
  });
}

async function updateLiffEndpoint(url: string): Promise<void> {
  const channelId = required(join(root, 'apps/api/.env.tunnel'), 'LINE_LOGIN_CHANNEL_ID');
  const liffId = required(join(root, 'apps/web/.env.tunnel'), 'VITE_LIFF_ID');
  const secret = required(join(homedir(), '.config/coach/local-secrets.env'), 'LOCAL_LINE_LOGIN_CHANNEL_SECRET');

  const tokenResponse = await fetch('https://api.line.me/v2/oauth/accessToken', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: channelId, client_secret: secret }),
  });
  if (!tokenResponse.ok) throw new Error(`取得 channel access token 失敗（${tokenResponse.status}）`);
  const { access_token: token } = (await tokenResponse.json()) as { access_token: string };

  const response = await fetch(`https://api.line.me/liff/v1/apps/${encodeURIComponent(liffId)}`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ view: { url } }),
  });
  if (!response.ok) throw new Error(`更新 LIFF Endpoint 失敗（${response.status}）`);
}

const build = spawnSync('pnpm', ['--filter', '@coach/web', 'exec', 'vite', 'build', '--mode', 'tunnel'], {
  cwd: root,
  stdio: 'inherit',
});
if (build.status !== 0) process.exit(build.status ?? 1);

const wranglerArgs = ['--filter', '@coach/api', 'exec', 'wrangler', 'dev', '--env-file', '.env.tunnel', '--port', String(port)];
children.push(spawn('pnpm', wranglerArgs, { cwd: root, stdio: 'inherit' }));
// 先確認設定正確，才開公開通道
await checkHealth();
const url = await startTunnel();
await updateLiffEndpoint(url);
console.log(`LIFF Endpoint 已更新：${url}（Ctrl+C 結束）`);
