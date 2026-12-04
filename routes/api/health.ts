import { defineHandler } from "void";
import { db } from "void/db";
import { drafts } from "../../db/schema";
export const GET = defineHandler(async () => ({
  ok: !!(await db.select({ slug: drafts.slug }).from(drafts).limit(1)),
}));
