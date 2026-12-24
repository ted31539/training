/** 部署時以 `wrangler --define` 注入（階段 5）；本地沒有注入時是 `dev`。 */
declare const __BUILD_ID__: string | undefined;

export const BUILD_ID = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'dev';
