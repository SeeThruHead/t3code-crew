import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useMessages } from "gt-react";

import { resolveThreadStatusPill } from "~/components/Sidebar.logic";
import { cn } from "~/lib/utils";
import { buildThreadRouteParams, resolveThreadRouteRef } from "~/threadRoutes";

import type { Captain } from "./Crew";

export type RouteThread = Pick<EnvironmentThreadShell, "environmentId" | "id">;

export function useRouteThread(): RouteThread | null {
  const ref = resolveThreadRouteRef(useParams({ strict: false }));
  return ref === null ? null : { environmentId: ref.environmentId, id: ref.threadId };
}

export function useOpenThread(): (thread: RouteThread) => void {
  const navigate = useNavigate();
  return (thread) =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id)),
    });
}

export const isRouteThread = (route: RouteThread | null, thread: RouteThread): boolean =>
  route !== null && route.environmentId === thread.environmentId && route.id === thread.id;

export function StatusDot({ thread }: { thread: EnvironmentThreadShell }) {
  const m = useMessages();
  const pill = resolveThreadStatusPill({ thread });
  if (pill === null) return null;
  return (
    <span
      role="img"
      aria-label={m(pill.label)}
      className={cn("size-1.5 shrink-0 rounded-full", pill.dotClass)}
    />
  );
}

export function CaptainAvatar({ captain }: { captain: Pick<Captain, "avatar" | "name"> }) {
  return (
    <span
      aria-hidden
      className="flex size-4 shrink-0 items-center justify-center text-sm leading-none"
    >
      {captain.avatar ?? captain.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export const needsYou = (thread: EnvironmentThreadShell): boolean =>
  thread.hasPendingApprovals || thread.hasPendingUserInput;

export const needsYouCount = (captain: Captain): number =>
  [...(captain.lead === null ? [] : [captain.lead]), ...captain.workers].filter(needsYou).length;

export function NeedsYouBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="ms-auto flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-primary px-1 text-3xs font-medium text-primary-foreground">
      {count}
    </span>
  );
}
