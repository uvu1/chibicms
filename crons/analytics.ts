import { defineScheduled } from "void";
import { collect } from "../server/analytics";
export const cron = "5 0 * * *";
export default defineScheduled(async (event, env) => {
  if (!import.meta.env.DEV) await collect(env, event.scheduledTime);
});
