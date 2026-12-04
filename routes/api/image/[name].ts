import { defineHandler } from "void";
import { repository } from "../../../server/repository";
export const GET = defineHandler(async (c) => {
  const name = c.req.param("name")!,
    data = await repository(c.env).image(name);
  if (!data) return c.notFound();
  return new Response(data, {
    headers: {
      "Content-Type": "image/" + name.split(".").pop()!.replace("jpg", "jpeg"),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
