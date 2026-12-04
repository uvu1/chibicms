import { SignJWT, importPKCS8 } from "jose";
export async function googleToken(
  email: string,
  privateKey: string,
  scope: string,
): Promise<string> {
  const url = "https://oauth2.googleapis.com/token";
  const key = await importPKCS8(privateKey.replace(/\\n/g, "\n"), "RS256");
  const assertion = await new SignJWT({
    scope,
  })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(email)
    .setAudience(url)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(key);
  const response = await fetch(url, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok) throw new Error("Google 認証に失敗しました");
  return ((await response.json()) as { access_token: string }).access_token;
}
