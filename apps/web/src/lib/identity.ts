import type { Identity } from '@coach/shared';

/**
 * 目前身分的 query key 前綴，例：`['coach', coachId]`。
 * 所有 query key 都要以它開頭，不同身分的快取才不會混在一起（見 05-architecture.md〈B8〉〈前端資料來源與快取〉）。
 */
export const identityKey = (identity: Identity) =>
  identity.type === 'coach' ? (['coach', identity.coachId] as const) : (['student', identity.studentId] as const);

export function isSameIdentity(a: Identity | undefined, b: Identity | undefined): boolean {
  return a !== undefined && b !== undefined && identityKey(a).join() === identityKey(b).join();
}
