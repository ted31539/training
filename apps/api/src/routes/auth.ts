/** `/auth/*`（見 05-architecture.md〈B4. 登入與授權〉、04-api-spec.md〈B7. API〉）。 */
import { authSelectSchema, type AuthLineResponse, type AuthSelectResponse } from '@coach/shared';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import { findIdentity, hasDisabledStudent, identityId, listIdentities } from '../auth/identities.ts';
import { type LineProfile, resolveLogin } from '../auth/line.ts';
import { createSession } from '../auth/sessions.ts';
import { issueToken, sha256Hex, verifyToken } from '../auth/token.ts';
import { transact, type Transaction, withDb } from '../db/client.ts';
import { authSessions, lineUsers, loginTickets } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { enforceRateLimit } from '../middleware/rate-limit.ts';
import { parse, readJson } from '../request.ts';
import type { AppContext } from '../types.ts';

const TICKET_TTL = 2 * 60 * 1000;

/** 每次登入都更新顯示名稱、大頭貼與登入時間。 */
async function upsertLineUser(tx: Transaction, { sub, name, picture }: LineProfile, now: Date) {
  const profile = { displayName: name, pictureUrl: picture ?? null, lastLoginAt: now, updatedAt: now };
  const [row] = await tx
    .insert(lineUsers)
    .values({ lineUserId: sub, ...profile, createdAt: now })
    .onConflictDoUpdate({ target: lineUsers.lineUserId, set: profile })
    .returning();
  return row!;
}

export const auth = new Hono<AppContext>()
  .post('/line', async (c) => {
    const { now } = c.var;
    const { profile, forceSelect } = await resolveLogin(c, await readJson(c));

    // 以下兩項都在查資料庫之前
    const subHash = await sha256Hex(profile.sub);
    const blockedSubs = (c.env.BLOCKED_LINE_SUBS ?? '').split(',').map((hash) => hash.trim());
    if (blockedSubs.includes(subHash)) throw new AppError('UNAUTHENTICATED', '登入失敗，請重新開啟');
    await enforceRateLimit(c, 'RATE_LIMIT_LINE_SUB', subHash);

    const response = await withDb(c, (db) =>
      transact(db, async (tx): Promise<AuthLineResponse> => {
        const lineUser = await upsertLineUser(tx, profile, now);
        const available = await listIdentities(tx, lineUser.id);
        const identities = available.map(({ option }) => option);

        if (available.length === 0) {
          return {
            identities,
            lastIdentity: null,
            ...((await hasDisabledStudent(tx, lineUser.id))
              ? { blocked: 'student_disabled' as const }
              : { lineUserId: profile.sub }),
          };
        }

        const remembered = findIdentity(available, lineUser.lastIdentityType, lineUser.lastIdentityId);
        const direct = remembered ?? (available.length === 1 ? available[0] : undefined);
        if (direct && !forceSelect) {
          const sessionToken = await createSession(tx, c.env, { lineUserRef: lineUser.id, auth: direct.auth, now });
          return { sessionToken, role: direct.auth.role, identity: direct.option };
        }

        const { token, hash } = await issueToken(c.env.TOKEN_MAC_KEY, 'ticket');
        await tx.insert(loginTickets).values({
          tokenHash: hash,
          lineUserRef: lineUser.id,
          expiresAt: new Date(now.getTime() + TICKET_TTL),
          createdAt: now,
          updatedAt: now,
        });
        return { identities, lastIdentity: remembered?.option ?? null, loginTicket: token };
      }),
    );
    return c.json(response);
  })
  .post('/select', async (c) => {
    const { now } = c.var;
    const { loginTicket, identity } = parse(authSelectSchema, await readJson(c));
    const ticketInvalid = () => new AppError('UNAUTHENTICATED', '登入已逾時，請重新登入');
    const hash = await verifyToken(c.env.TOKEN_MAC_KEY, 'ticket', loginTicket);
    if (!hash) throw ticketInvalid();

    const response = await withDb(c, (db) =>
      transact(db, async (tx): Promise<AuthSelectResponse | undefined> => {
        // 條件式 UPDATE：同一張 ticket 同時送兩次，也只有一次更新得到
        const [ticket] = await tx
          .update(loginTickets)
          .set({ usedAt: now, updatedAt: now })
          .where(and(eq(loginTickets.tokenHash, hash), isNull(loginTickets.usedAt), gt(loginTickets.expiresAt, now)))
          .returning({ lineUserRef: loginTickets.lineUserRef });
        if (!ticket) throw ticketInvalid();

        const { lineUserRef } = ticket;
        const chosen = findIdentity(await listIdentities(tx, lineUserRef), identity.type, identityId(identity));
        // 不在這裡丟錯：丟錯會回滾，ticket 就變成還能再用
        if (!chosen) return undefined;
        const sessionToken = await createSession(tx, c.env, { lineUserRef, auth: chosen.auth, now });
        return { sessionToken, role: chosen.auth.role };
      }),
    );
    if (!response) throw new AppError('FORBIDDEN_ROLE', '無法使用這個身分，請重新登入');
    return c.json(response);
  })
  .post('/logout', async (c) => {
    await c.var.db.delete(authSessions).where(eq(authSessions.id, c.var.session.id));
    return c.body(null, 204);
  });
