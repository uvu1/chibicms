<script setup lang="ts">
import { ref, watch, onMounted } from "vue";
import { convert, pack, type Target } from "../shared/articles";
import DOMPurify from "dompurify";
const props = defineProps<{
  body: string;
  title: string;
  target: Target;
  images: Record<string, string>;
}>();
const html = ref(""),
  warnings = ref<string[]>([]),
  error = ref("");
let engine: typeof import("@ox-content/wasm") | undefined;
function render() {
  if (!engine) return;
  const result = convert(
    pack({ title: props.title }, props.body),
    props.target,
    (name) => props.images[name] || "/api/image/" + name,
  );
  const options = new engine.WasmParserOptions();
  options.gfm = true;
  options.tables = true;
  options.sanitize = true;
  try {
    html.value = DOMPurify.sanitize(engine.parseAndRender(result.body, options).html);
    warnings.value = result.warnings;
    error.value = "";
  } catch {
    error.value = "本文を描画できませんでした。";
  }
}
onMounted(async () => {
  try {
    const module = await import("@ox-content/wasm");
    await module.default();
    engine = module;
    render();
  } catch {
    error.value = "プレビューの読み込みに失敗しました。";
  }
});
watch(() => [props.body, props.target, props.images, props.title], render, { deep: true });
</script>
<template>
  <div class="preview">
    <p v-if="error" role="alert">{{ error }}</p>
    <small v-for="w in warnings" :key="w">{{ w }}</small>
    <article v-html="html"></article>
  </div>
</template>
<style scoped>
.preview {
  padding: 16px;
  background: white;
  border: 1px solid var(--line);
  border-radius: 8px;
  min-height: 280px;
  overflow-wrap: anywhere;
}
.preview :deep(img) {
  max-width: 100%;
}
.preview :deep(pre) {
  overflow: auto;
}
</style>
