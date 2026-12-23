/** 建置時由 vite.config 注入，必須與 Worker 的 build id 相同；本地是 `dev`。 */
declare const __BUILD_ID__: string;

export const BUILD_ID = __BUILD_ID__;
