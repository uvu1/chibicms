import { test } from "node:test";
import assert from "node:assert/strict";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { verifyAccessUser } from "../server/access.ts";

test("Access の署名・期限・アプリ・発行元・本人メールをすべて照合する", async (t) => {
  const issuer = "https://cms-test.cloudflareaccess.com";
  const env = {
    ACCESS_TEAM_DOMAIN: issuer,
    ACCESS_AUD: "cms",
    ACCESS_OWNER_EMAIL: "owner@example.org",
  };
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = await exportJWK(publicKey);
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ keys: [{ ...jwk, kid: "test" }] }),
  );
  const claims = {
    iss: issuer,
    aud: "cms",
    email: env.ACCESS_OWNER_EMAIL,
    sub: "test",
    exp: Math.floor(Date.now() / 1000) + 600,
  };
  const sign = (overrides = {}, key = privateKey) =>
    new SignJWT({ ...claims, ...overrides })
      .setProtectedHeader({ alg: "RS256", kid: "test" })
      .sign(key);
  assert.equal(await verifyAccessUser(await sign(), env), true);
  for (const overrides of [
    { iss: "https://other.example" },
    { aud: "other" },
    { exp: 1 },
    { email: "other@example.org" },
  ])
    assert.equal(await verifyAccessUser(await sign(overrides), env), false);
  const other = await generateKeyPair("RS256");
  assert.equal(await verifyAccessUser(await sign({}, other.privateKey), env), false);
  assert.equal(await verifyAccessUser(undefined, env), false);
});
