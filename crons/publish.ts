import { defineScheduled } from "void";
import { tick } from "../server/publish";
export const cron = "* * * * *";
export default defineScheduled(async (_event, env) => {
  if (env.CMS_ORIGIN) await tick(env, env.CMS_ORIGIN);
});
