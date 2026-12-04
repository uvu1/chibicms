import { defineHandler } from "void";
import { storage } from "void/storage";
import { validImage } from "../../../shared/articles";
export const GET = defineHandler(async (c) => {
  const { revision, name } = c.req.param();
  if (!/^[a-z0-9-]{1,64}$/.test(revision) || !validImage(name)) return c.notFound();
  const obj = await storage.get("public/" + revision + "/" + name);
  if (!obj) return c.notFound();
  return new Response(obj.body, {
    headers: {
      "Content-Type": "image/" + name.split(".").pop()!.replace("jpg", "jpeg"),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
