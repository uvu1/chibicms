<script setup lang="ts">
import { ref } from "vue";
defineProps<{
  view: string;
  section: string;
  article: string;
  local: boolean;
  login: boolean;
  ready: boolean;
}>();
const emit = defineEmits<{ navigate: [string]; section: [string] }>();
const open = ref(false);
const workspace = [
  { id: "home", name: "ダッシュボード", icon: "▦" },
  { id: "list", name: "記事一覧", icon: "☰" },
];
const sections = [
  { name: "執筆", icon: "✎" },
  { name: "公開", icon: "↗" },
  { name: "分析", icon: "▥" },
];
function navigate(id: string, article = false) {
  open.value = false;
  if (article) emit("section", id);
  else emit("navigate", id);
}
</script>
<template>
  <aside class="sidebar">
    <div class="brand"><span class="mascot" aria-hidden="true"></span>Chibi CMS</div>
    <button
      v-if="!login"
      class="menu"
      :disabled="!ready"
      :aria-expanded="open"
      aria-controls="workspace-nav"
      @click="open = !open"
    >
      メニュー
    </button>
    <nav v-if="!login" id="workspace-nav" aria-label="メインナビゲーション" :class="{ open }">
      <div class="group">ワークスペース</div>
      <button
        v-for="item in workspace"
        :key="item.id"
        :disabled="!ready"
        :aria-current="view === item.id ? 'page' : undefined"
        @click="navigate(item.id)"
      >
        <span aria-hidden="true">{{ item.icon }}</span>{{ item.name }}
      </button>
      <template v-if="view === 'editor'">
        <div class="group article" :title="article">{{ article || "新規記事" }}</div>
        <button
          v-for="item in sections"
          :key="item.name"
          :aria-current="section === item.name ? 'page' : undefined"
          @click="navigate(item.name, true)"
        >
          <span aria-hidden="true">{{ item.icon }}</span>{{ item.name }}
        </button>
      </template>
    </nav>
    <div class="account">
      <b>u</b>
      <div>
        <strong>{{ local ? "ローカル開発" : "uvu1" }}</strong><small>uvu1 / articles</small>
      </div>
    </div>
  </aside>
</template>
<style scoped>
.sidebar {
  position: sticky;
  top: 0;
  align-self: start;
  height: 100dvh;
  display: flex;
  flex-direction: column;
  padding: 30px 16px 20px;
  background: var(--page-bg);
  border-right: 1px solid var(--line);
  min-width: 0;
}
.brand {
  padding-left: 8px;
}
.menu {
  display: none;
}
nav {
  margin-top: 40px;
  overflow: auto;
}
.group,
.account small {
  color: var(--muted);
  font-size: 13px;
}
.group {
  margin: 0 8px 9px;
  font-weight: 600;
}
.article {
  border-top: 1px solid var(--line);
  padding-top: 22px;
  margin-top: 22px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
nav button {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  text-align: left;
  margin: 2px 0;
  padding: 10px;
  border: 0;
  background: transparent;
  font-weight: 550;
}
nav button span {
  width: 18px;
  text-align: center;
  font-size: 18px;
}
nav button[aria-current] {
  background: var(--tint);
  color: var(--accent);
  font-weight: 750;
}
nav button:hover {
  background: var(--tint);
}
.account {
  margin-top: auto;
  border-top: 1px solid var(--line);
  padding: 18px 8px 0;
  display: flex;
  align-items: center;
  gap: 10px;
}
.account b {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--accent-soft);
}
.account strong,
.account small {
  display: block;
  font-size: 13px;
}
.account small {
  background: none;
  padding: 0;
  margin-top: 3px;
}
@media (max-width: 720px) {
  .sidebar {
    position: static;
    height: auto;
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    padding: 12px 16px;
    border-right: 0;
    border-bottom: 1px solid var(--line);
  }
  .brand {
    padding: 0;
  }
  .menu {
    display: block;
  }
  nav {
    display: none;
    grid-column: 1/-1;
    margin-top: 16px;
  }
  nav.open {
    display: block;
  }
  .account {
    display: none;
  }
}
</style>
