export interface AppContext {
  Bindings: Env;
  Variables: {
    /** 這個請求的「現在時間」；後端與 SQL 一律用它，不呼叫 now()。 */
    now: Date;
    requestId: string;
  };
}
