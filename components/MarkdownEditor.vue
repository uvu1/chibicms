<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from "vue";
import { EditorView, basicSetup } from "codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { vim } from "@replit/codemirror-vim";
import { Compartment, EditorState } from "@codemirror/state";
const props = defineProps<{ modelValue: string }>();
const emit = defineEmits<{ "update:modelValue": [string]; image: [File] }>();
const host = ref<HTMLElement>();
const vimEnabled = ref(false);
const keymap = new Compartment();
const preferenceKey = "chibicms.editor.vim";
const keymapExtension = () => (vimEnabled.value ? vim({ status: true }) : []);
let view: EditorView;
function toggleVim() {
  vimEnabled.value = !vimEnabled.value;
  view.dispatch({ effects: keymap.reconfigure(keymapExtension()) });
  try {
    localStorage.setItem(preferenceKey, String(vimEnabled.value));
  } catch {
    // The preference still applies to the current editor when storage is unavailable.
  }
  view.focus();
}
onMounted(() => {
  try {
    vimEnabled.value = localStorage.getItem(preferenceKey) === "true";
  } catch {
    // Use ordinary input when storage is unavailable.
  }
  view = new EditorView({
    parent: host.value,
    state: EditorState.create({
      doc: props.modelValue,
      extensions: [
        keymap.of(keymapExtension()),
        basicSetup,
        markdown(),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ "aria-label": "Markdown 本文" }),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) emit("update:modelValue", u.state.doc.toString());
        }),
        EditorView.domEventHandlers({
          paste: (event) => {
            const file = event.clipboardData?.files[0];
            if (!file?.type.startsWith("image/")) return false;
            event.preventDefault();
            emit("image", file);
            return true;
          },
        }),
      ],
    }),
  });
});
watch(
  () => props.modelValue,
  (value) => {
    if (view && view.state.doc.toString() !== value)
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
  },
);
onBeforeUnmount(() => view?.destroy());
</script>
<template>
  <div class="code">
    <div ref="host"></div>
    <div class="input-options">
      <label><input type="checkbox" :checked="vimEnabled" @change="toggleVim" /> Vim モード</label>
      <span v-if="vimEnabled"><kbd>i</kbd> 挿入 · <kbd>Esc</kbd> ノーマル</span>
    </div>
  </div>
</template>
<style scoped>
.input-options {
  border-top: 1px solid var(--line);
  padding: 6px 10px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  color: var(--muted);
  font-size: 12px;
}
.input-options label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
}
.input-options input {
  width: auto;
  accent-color: var(--accent);
}
.code {
  border: 1px solid var(--line);
  border-radius: 8px;
  overflow: hidden;
}
.code :deep(.cm-content) {
  min-height: 280px;
  font: 15px/1.8 var(--mono);
}
.code :deep(.cm-gutters) {
  background: var(--tint);
  color: var(--muted);
  border: 0;
}
</style>
