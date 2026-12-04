import { googleToken } from "./google-token";
import { db, and, eq } from "void/db";
import { publications, metrics } from "../db/schema";
import { dayKey } from "../shared/articles";
import { check, type Bindings } from "./github";
export function delta(prior: number | null | undefined, current: number | null) {
  return current !== null && prior != null && current >= prior ? current - prior : null;
}
async function responseJson(url: string, init: RequestInit) {
  const r = await fetch(url, init);
  check(r.ok, "Analytics HTTP " + r.status, 502);
  return (await r.json()) as any;
}
export async function collect(env: Bindings, now: number) {
  const day = dayKey(now - 86400000),
    priorDay = dayKey(now - 2 * 86400000);
  const pubs = await db.select().from(publications);
  let google: Promise<string> | undefined;
  const failed = new Set<string>();
  for (const p of pubs) {
    try {
      let views: number | null = null,
        cumulative: number | null = null;
      if (p.target === "qiita") {
        const result = await responseJson(
          "https://qiita.com/api/v2/items/" + encodeURIComponent(p.external),
          { headers: { Authorization: "Bearer " + env.QIITA_TOKEN } },
        );
        cumulative = typeof result.page_views_count === "number" ? result.page_views_count : null;
        const prev = await db
          .select()
          .from(metrics)
          .where(
            and(eq(metrics.slug, p.slug), eq(metrics.target, p.target), eq(metrics.day, priorDay)),
          )
          .get();
        views = delta(prev?.cumulative, cumulative);
      } else if (p.target === "zenn") {
        google ??= googleToken(
          env.GA_SERVICE_EMAIL,
          env.GA_PRIVATE_KEY,
          "https://www.googleapis.com/auth/analytics.readonly",
        );
        const page = "/" + (env.ZENN_USER || "uvu1") + "/articles/" + p.external;
        const result = await responseJson(
          "https://analyticsdata.googleapis.com/v1beta/properties/" +
            env.GA_PROPERTY +
            ":runReport",
          {
            method: "POST",
            headers: {
              Authorization: "Bearer " + (await google),
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              dateRanges: [{ startDate: day, endDate: day }],
              metrics: [{ name: "screenPageViews" }],
              dimensionFilter: {
                filter: {
                  fieldName: "pagePath",
                  stringFilter: { matchType: "EXACT", value: page },
                },
              },
            }),
          },
        );
        views = Number(result.rows?.[0]?.metricValues?.[0]?.value || 0);
      } else {
        const path = "/articles/" + p.external;
        const result = await responseJson("https://api.cloudflare.com/client/v4/graphql", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + env.CF_ANALYTICS_TOKEN,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            query:
              "query($account:String!,$filter:RumPageloadEventsAdaptiveGroupsFilter_InputObject!){viewer{accounts(filter:{accountTag:$account}){rumPageloadEventsAdaptiveGroups(limit:1,filter:$filter){count}}}}",
            variables: {
              account: env.CF_ACCOUNT_ID,
              filter: {
                date: day,
                requestHost: env.SITE_HOST || "uvu1.me",
                requestPath_in: [path, path + "/"],
              },
            },
          }),
        });
        const groups = result.data?.viewer?.accounts?.[0]?.rumPageloadEventsAdaptiveGroups;
        check(
          !result.errors && Array.isArray(groups),
          "Cloudflare Web Analytics を取得できませんでした",
          502,
        );
        views = Number(groups[0]?.count || 0);
      }
      await db
        .insert(metrics)
        .values({ slug: p.slug, target: p.target, day, views, cumulative })
        .onConflictDoUpdate({
          target: [metrics.slug, metrics.target, metrics.day],
          set: { views, cumulative },
        });
    } catch {
      failed.add(p.target);
    }
  }
  if (failed.size) throw Error("集計に失敗した媒体: " + [...failed].join(", "));
}
