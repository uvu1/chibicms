import { useEffect, useState } from "react";
import { overview } from "./project";

type LinkState = { linked: boolean; matches: boolean };
async function request(action: string, accountId?: string) {
  const response = await fetch("/api/auth/chibi/pocket", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-chibi-pocket": action,
      ...(accountId ? { "x-pagescms-account": accountId } : {}),
    },
    body: "{}",
  });
  if (!response.ok) throw Error("Pocket ID の確認に失敗しました");
  return response.json() as Promise<LinkState & { authenticated?: boolean }>;
}
export function LinkAccess({ accountId }: { accountId: string }) {
  const [state, set] = useState<LinkState>();
  const [error, warn] = useState(false);
  const [pending, lock] = useState(false);
  useEffect(() => {
    let active = true;
    request("status", accountId)
      .then((data) => {
        if (active) set(data);
      })
      .catch(() => {
        if (active) warn(true);
      });
    return () => {
      active = false;
    };
  }, [accountId]);
  async function toggle() {
    if (
      !state ||
      pending ||
      !confirm(
        state.linked
          ? "自動ログインを解除しますか？ 次回から GitHub ログインが必要です。"
          : "現在の Pocket ID と GitHub アカウントを連携し、次回から自動ログインしますか？",
      )
    )
      return;
    lock(true);
    warn(false);
    try {
      set(await request(state.linked ? "unlink" : "link", accountId));
    } catch {
      warn(true);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="space-y-2 rounded-lg border p-4">
      <strong>Pocket ID 自動ログイン</strong>
      {state && (
        <p>
          {state.matches ? "連携済み" : state.linked ? "別の本人識別子が連携済みです。" : "未連携"}{" "}
          <button className="underline" disabled={pending} onClick={toggle}>
            {state.linked ? "連携を解除" : "Pocket ID を連携"}
          </button>
        </p>
      )}
      {error && <p role="alert">連携状態を確認できません。GitHub でログインし直してください。</p>}
    </div>
  );
}

// Only resume a project URL on this origin. A failed attempt leaves standard GitHub sign-in available.
function destination() {
  const next = new URLSearchParams(location.search).get("redirect") ?? "";
  if (!next.startsWith(overview + "/") || next.includes("\\")) return overview;
  const url = new URL(next, location.origin);
  return url.origin === location.origin && url.pathname.startsWith(overview + "/")
    ? url.href
    : overview;
}
let active: Promise<{ authenticated?: boolean }> | undefined;
export default function PocketSignIn() {
  const [message, set] = useState("");
  async function login(manual: boolean) {
    try {
      active ??= request(manual ? "login" : "auto").finally(() => {
        active = undefined;
      });
      if ((await active).authenticated) location.replace(destination());
      else set("初回は GitHub でログインして、アカウント設定の「Pocket ID」から連携してください。");
    } catch {
      set("Pocket ID を確認できません。GitHub でログインできます。");
    }
  }
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (location.pathname !== "/sign-in" || params.has("error") || params.has("deleted")) return;
    const last = Number(sessionStorage.getItem("chibi-attempt") ?? 0);
    if (Date.now() - last < 15000) return;
    sessionStorage.setItem("chibi-attempt", String(Date.now()));
    void login(false);
  }, []);
  return (
    <div className="space-y-2">
      <button type="button" className="underline" onClick={() => login(true)}>
        Pocket ID でログイン
      </button>
      <p role="status">{message}</p>
    </div>
  );
}
