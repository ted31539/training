import { secureHeaders } from 'hono/secure-headers';

/** 內容同靜態檔的 CSP（見 05-architecture.md〈B3〉〈安全 header〉）；Sentry 主機只有前端建置時知道，API 不需要。 */
export const securityHeaders = secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'data:', 'https://profile.line-scdn.net', 'https://sprofile.line-scdn.net'],
    connectSrc: ["'self'", 'https://api.line.me', 'https://*.line-scdn.net'],
    fontSrc: ["'self'"],
    frameAncestors: ["'none'"],
    baseUri: ["'none'"],
    formAction: ["'self'"],
    objectSrc: ["'none'"],
  },
  strictTransportSecurity: 'max-age=31536000',
});
