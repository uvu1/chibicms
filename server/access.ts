import { createRemoteJWKSet, jwtVerify } from "jose";

let cached: { issuer: string; keys: ReturnType<typeof createRemoteJWKSet> } | undefined;

export async function verifyAccessUser(
  token: string | undefined,
  env: {
    ACCESS_TEAM_DOMAIN?: string;
    ACCESS_AUD?: string;
    ACCESS_OWNER_EMAIL?: string;
  },
) {
  const issuer = env.ACCESS_TEAM_DOMAIN?.replace(/\/$/, "");
  if (
    !token ||
    !issuer ||
    !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) ||
    !env.ACCESS_AUD ||
    !env.ACCESS_OWNER_EMAIL
  )
    return false;
  if (cached?.issuer !== issuer)
    cached = { issuer, keys: createRemoteJWKSet(new URL(issuer + "/cdn-cgi/access/certs")) };
  try {
    const { payload } = await jwtVerify(token, cached.keys, {
      algorithms: ["RS256"],
      issuer,
      audience: env.ACCESS_AUD,
      requiredClaims: ["exp", "email", "sub"],
    });
    return (
      typeof payload.email === "string" &&
      payload.email.toLowerCase() === env.ACCESS_OWNER_EMAIL.toLowerCase()
    );
  } catch {
    return false;
  }
}
