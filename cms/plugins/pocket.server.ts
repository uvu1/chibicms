import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint, getAuthoritativeSessionFromCtx } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { accessIdentity } from "../../server/access";

// The single owner's immutable GitHub ID, not a mutable username or email.
const githubOwner = "53385458";
const eligible = `SELECT u.id AS user_id, a.id AS account_id FROM user u
  JOIN account a ON a.user_id=u.id
  WHERE u.email_verified=1 AND u.onboarding_completed_at IS NOT NULL
  AND a.provider_id='github' AND a.account_id=?`;

export function pocketAuth(env: Record<string, string>, db: D1Database): BetterAuthPlugin {
  return {
    id: "chibi-pocket",
    endpoints: {
      chibiPocket: createAuthEndpoint(
        "/chibi/pocket",
        { method: "POST", requireHeaders: true },
        async (ctx) => {
          ctx.setHeader("cache-control", "private, no-store");
          const headers = ctx.headers;
          const action = headers.get("x-chibi-pocket");
          if (
            !env.BETTER_AUTH_URL ||
            headers.get("origin") !== env.BETTER_AUTH_URL ||
            !headers.get("content-type")?.startsWith("application/json")
          )
            throw new APIError("FORBIDDEN");
          const identity = await accessIdentity(
            headers.get("cf-access-jwt-assertion") ?? undefined,
            env,
          );
          if (!identity) throw new APIError("UNAUTHORIZED");
          const digest = await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(JSON.stringify(identity)),
          );
          const hash = Array.from(new Uint8Array(digest), (byte) =>
            byte.toString(16).padStart(2, "0"),
          ).join("");
          const current = await getAuthoritativeSessionFromCtx(ctx);
          if (action === "link" || action === "unlink" || action === "status") {
            if (!current || current.user.id !== headers.get("x-pagescms-account"))
              throw new APIError("UNAUTHORIZED");
            const id = current.user.id;
            if (action === "link") {
              // Never replace another binding, including when an Access identity changes.
              await db
                .prepare(`INSERT OR IGNORE INTO chibi_pocket_link(singleton,identity_hash,user_id,account_id)
              SELECT 1,?,user_id,account_id FROM (${eligible}) WHERE user_id=?`)
                .bind(hash, githubOwner, id)
                .run();
            }
            if (action === "unlink")
              await db
                .prepare("DELETE FROM chibi_pocket_link WHERE singleton=1 AND user_id=?")
                .bind(id)
                .run();
            const link = await db
              .prepare(
                "SELECT identity_hash FROM chibi_pocket_link WHERE singleton=1 AND user_id=?",
              )
              .bind(id)
              .first<{ identity_hash: string }>();
            if (action === "link" && link?.identity_hash !== hash) throw new APIError("FORBIDDEN");
            return ctx.json({ linked: !!link, matches: link?.identity_hash === hash });
          }
          if (action !== "auto" && action !== "login") throw new APIError("BAD_REQUEST");
          if (current || (action === "auto" && ctx.getCookie("__Host-chibi-signed-out") === "1"))
            return ctx.json({ authenticated: false });
          const link = await db
            .prepare(`SELECT owner.user_id FROM (${eligible}) owner
          JOIN chibi_pocket_link l ON l.user_id=owner.user_id AND l.account_id=owner.account_id
          WHERE l.singleton=1 AND l.identity_hash=?`)
            .bind(githubOwner, hash)
            .first<{ user_id: string }>();
          if (!link) return ctx.json({ authenticated: false });
          // Better Auth owns the session, Pages sign-in allowlist hooks and cookie lifecycle.
          const adapter = ctx.context.internalAdapter;
          const user = await adapter.findUserById(link.user_id);
          if (!user?.emailVerified) throw new APIError("FORBIDDEN");
          const session = await adapter.createSession(user.id, true);
          if (!session) throw new APIError("UNAUTHORIZED");
          await setSessionCookie(ctx, { session, user }, true);
          ctx.setCookie("__Host-chibi-signed-out", "", {
            secure: true,
            httpOnly: true,
            sameSite: "lax",
            path: "/",
            maxAge: 0,
          });
          return ctx.json({ authenticated: true });
        },
      ),
    },
  };
}
