import type { ClientPluginModule } from "pagescms";
export default (() => ({
  ui: {
    slots: {
      appRoot: () => import("./landing"),
      dashboardTop: () => import("./shortcut"),
      repositoryPageTop: () => import("./overview"),
      entryActions: () => import("./entry"),
    },
    accountSettings: [
      {
        id: "chibi-pocket",
        label: "Pocket ID",
        load: async () => ({ default: (await import("./pocket")).LinkAccess }),
      },
    ],
    signInLegal: () => import("./pocket"),
  },
})) satisfies ClientPluginModule;
