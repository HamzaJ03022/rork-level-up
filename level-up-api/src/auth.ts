import { createRemoteJWKSet, jwtVerify } from "jose";
import type { MiddlewareHandler } from "hono";
import type { AppEnv, Env } from "./env";

type Verifier = { issuer: string; jwks: ReturnType<typeof createRemoteJWKSet> };
let cached: { key: string; verifier: Verifier } | null = null;

/** Clerk publishable keys are `pk_(test|live)_<base64("<frontend-api-host>$")>`. */
function frontendApiHost(publishableKey: string): string | null {
  const encoded = publishableKey.replace(/^pk_(test|live)_/, "");
  try {
    const host = atob(encoded).replace(/\$$/, "");
    return /^[a-z0-9.-]+$/i.test(host) ? host : null;
  } catch {
    return null;
  }
}

function getVerifier(env: Env): Verifier | null {
  const key = env.CLERK_PUBLISHABLE_KEY ?? env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;
  if (!key) return null;
  if (cached?.key === key) return cached.verifier;
  const host = frontendApiHost(key);
  if (!host) return null;
  const issuer = `https://${host}`;
  const verifier = { issuer, jwks: createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`)) };
  cached = { key, verifier };
  return verifier;
}

/** Requires a valid Clerk session token so the AI endpoints can't be used by anyone on the internet. */
export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const verifier = getVerifier(c.env);
  if (!verifier) {
    console.error("[auth] Clerk publishable key missing or invalid on the server");
    return c.json({ error: "Sign-in is not configured on the server." }, 503);
  }

  const header = c.req.header("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return c.json({ error: "Please sign in to use AI features." }, 401);

  try {
    const { payload } = await jwtVerify(token, verifier.jwks, {
      issuer: verifier.issuer,
      clockTolerance: 10,
    });
    if (!payload.sub) throw new Error("no sub");
    c.set("userId", payload.sub);
  } catch (err) {
    console.warn("[auth] token rejected:", err instanceof Error ? err.message : String(err));
    return c.json({ error: "Your session expired. Please sign in again." }, 401);
  }

  await next();
};
