import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { unpack, validSlug } from "../../shared/articles.ts";

// Offline-only: use the pinned core's field pipeline, not just its YAML encoder.
const src = resolve(import.meta.dirname, "../node_modules/pagescms/src");
const bundle = await build({
  stdin: {
    resolveDir: src,
    contents: `
    export {validateConfigurationSource} from '#/shared/configuration-source'
    export {normalizeConfiguration} from '#/shared/configuration'
    export {configuredMediaSchemas} from '#/shared/configuration-content'
    export {parseContent,serializeContent} from '#/shared/content-serialization'
    export {projectContentFields,transformContentFields} from '#/lib/content-field-values'
    export {transformMediaFieldValues} from '#/lib/media-field-values'
    export {contentValidationIssues} from '#/lib/content-validation'
    export {preserveUnmanagedDocument} from '#/lib/i18n-values'
  `,
  },
  alias: { "#": src, "#pagescms/deployment/client": src + "/deployment/default/client.ts" },
  bundle: true,
  platform: "node",
  write: false,
  format: "esm",
});
const core = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].contents).toString("base64")
);
const checked = core.validateConfigurationSource(
  readFileSync(new URL("../../config/articles/.pages.yml", import.meta.url), "utf8"),
);
if (checked.diagnostics.length)
  throw Error("Invalid .pages.yml: " + JSON.stringify(checked.diagnostics));
const configuration = core.normalizeConfiguration(checked.configuration);
export const schema = configuration.content[0];
if (
  configuration.content.length !== 1 ||
  schema.name !== "articles" ||
  schema.format !== "yaml-frontmatter" ||
  !configuration.settings.content.merge
)
  throw Error("Expected one merged Markdown collection");
const fields = schema.fields;
const media = core.configuredMediaSchemas(configuration);

// Mirrors 3.11.0 entry-editor.ts for nonlocalized, merged yaml-frontmatter.
export function formSave(source: string, edits: Record<string, unknown> = {}) {
  const original = core.parseContent(source, { format: schema.format });
  const read = core.transformContentFields(
    fields,
    core.transformMediaFieldValues(fields, original, media, "read"),
    "read",
    { configuration },
  );
  const managed = core.projectContentFields(fields, { ...read, ...edits });
  if (core.contentValidationIssues(fields, managed, media, schema.list).length)
    throw Error("フォームの入力規則に適合しません");
  const write = core.transformContentFields(
    fields,
    core.transformMediaFieldValues(fields, managed, media, "write"),
    "write",
    { configuration },
  );
  return core.serializeContent(core.preserveUnmanagedDocument(schema, original, write), {
    originalSource: source,
    format: schema.format,
  }) as string;
}
export function normalize(source: string) {
  const before = unpack(source);
  const output = formSave(source);
  const after = unpack(output);
  if (!isDeepStrictEqual(before.meta, after.meta)) throw Error("メタデータの変更を検出");
  if (before.body !== after.body && before.body.replace(/^\r?\n/, "") !== after.body)
    throw Error("本文の変更を検出");
  if (formSave(output) !== output) throw Error("再保存時に差分を検出");
  return output;
}

export function migrate(directory: string, patch?: string) {
  const files = readdirSync(directory, { withFileTypes: true }).filter((e) =>
    e.name.endsWith(".md"),
  );
  if (!files.length) throw Error("原稿がありません");
  const temp = mkdtempSync(join(tmpdir(), "chibi-"));
  let changed = 0;
  try {
    for (const side of ["before", "after"])
      mkdirSync(join(temp, side, "articles"), { recursive: true });
    for (const file of files) {
      if (!file.isFile() || !validSlug(file.name.slice(0, -3)))
        throw Error("ファイル名または種類を確認してください");
      const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        readFileSync(join(directory, file.name)),
      );
      let output: string;
      try {
        output = normalize(source);
      } catch {
        throw Error(`${file.name}: 書式・値・再保存の検証に失敗。パッチは生成しません`);
      }
      if (output === source) continue;
      changed++;
      if (patch) {
        writeFileSync(join(temp, "before/articles", file.name), source);
        writeFileSync(join(temp, "after/articles", file.name), output);
      }
    }
    if (patch && changed) {
      const diff = spawnSync(
        "git",
        [
          "-c",
          "core.autocrlf=false",
          "diff",
          "--no-index",
          "--no-prefix",
          "--no-color",
          "--no-ext-diff",
          "--no-textconv",
          "before",
          "after",
        ],
        { cwd: temp, maxBuffer: 64 * 1024 * 1024 },
      );
      if (diff.status !== 1 || diff.error || !diff.stdout.length) throw Error("git diff failed");
      writeFileSync(patch, diff.stdout, { flag: "wx", mode: 0o600 });
    }
    return { total: files.length, changed };
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
if (import.meta.main) {
  const [dir, option, patch, ...rest] = process.argv.slice(2);
  if (!dir || rest.length || (option !== undefined && !(option === "--patch" && patch)))
    throw Error("articles.ts <articles-dir> [--patch <new-file>]");
  const { total, changed } = migrate(dir, patch);
  console.log(`${total} 件検証、要変換 ${changed} 件、再保存差分 0 件`);
  if (!patch && changed) process.exitCode = 1;
}
