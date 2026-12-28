import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("下書きの画像を、選択した媒体の公開版から取得できる", async ({ request }) => {
  const slug = "integration-" + randomUUID();
  const name = slug + ".png";
  const image = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jE8sAAAAASUVORK5CYII=",
    "base64",
  );
  const save = await request.post("/api/change", {
    data: {
      op: "save",
      slug,
      title: "画像付き参加記",
      body: `![会場](/images/${name})`,
      images: { [name]: image.toString("base64") },
    },
  });
  await expect(save).toBeOK();
  const { revision, commit } = await save.json();
  const draft = await request.get("/api/image/" + name);
  await expect(draft).toBeOK();
  expect(await draft.body()).toEqual(image);

  const path = `/media/${commit}/${name}`;
  expect((await request.get(path)).status()).toBe(404);
  const release = await request.post("/api/change", {
    data: { op: "release", slug, revision, targets: ["zenn"], fail: "zenn" },
  });
  await expect(release).toBeOK();
  expect((await request.get(path)).status()).toBe(404);
  const { id } = await release.json();
  await expect(
    await request.post("/api/change", {
      data: { op: "retry", id: id + "-zenn" },
    }),
  ).toBeOK();
  const state = await request.get("/api/state");
  await expect(state).toBeOK();
  const { publications } = await state.json();
  expect(publications.filter((p: { slug: string }) => p.slug === slug)).toEqual([
    expect.objectContaining({ target: "zenn", revision }),
  ]);
  const published = await request.get(path);
  await expect(published).toBeOK();
  expect(published.headers()["content-type"]).toBe("image/png");
  expect(await published.body()).toEqual(image);
});
