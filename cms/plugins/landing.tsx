import { useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { overview, projectLanding } from "./project";

// TanStack links do not pass through the Worker on client-side navigation.
export default function Landing() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  useEffect(() => {
    if (projectLanding(path) && location.pathname === path)
      location.replace(overview + location.search + location.hash);
  }, [path]);
  return null;
}
