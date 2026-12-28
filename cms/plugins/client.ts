import type { ClientPluginModule } from "pagescms";
export default (() => ({
  ui: {
    slots: {
      dashboardTop: () => import("./dashboard"),
      entryActions: () => import("./entry"),
    },
  },
})) satisfies ClientPluginModule;
