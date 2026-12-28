import type { ClientPluginModule } from "pagescms";
export default (() => ({
  ui: {
    slots: {
      appRoot: () => import("./landing"),
      dashboardTop: () => import("./shortcut"),
      repositoryPageTop: () => import("./overview"),
      entryActions: () => import("./entry"),
    },
    signInLegal: () => import("./pocket"),
  },
})) satisfies ClientPluginModule;
