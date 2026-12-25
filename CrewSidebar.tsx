import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { useAtomValue } from "@effect/atom-react";
import { ChevronRightIcon } from "lucide-react";
import { useState } from "react";

import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from "~/components/ui/sidebar";
import { cn } from "~/lib/utils";

import { accountsInSection } from "./AccountUsage";
import { AccountUsageRows, useAccountUsage } from "./AccountUsageRows";
import { leadsThread, type Captain, type Crew } from "./Crew";
import {
  CaptainAvatar,
  isRouteThread,
  NeedsYouBadge,
  needsYouCount,
  StatusDot,
  useOpenThread,
  useRouteThread,
  type RouteThread,
} from "./CrewParts";
import { crewAtom } from "./crewAtom";

const OTHER_THREADS_SHOWN = 40;

const BOUNDARY_LABEL = { home: "Home", work: "Work" } as const;

const containsRoute = (captain: Captain, route: RouteThread | null): boolean => {
  if (route === null) return false;
  if (leadsThread(captain, route)) return true;
  if (captain.workers.some((worker) => isRouteThread(route, worker))) return true;
  return captain.nested.some((nested) => containsRoute(nested, route));
};

function WorkerRows(props: {
  workers: ReadonlyArray<EnvironmentThreadShell>;
  route: RouteThread | null;
}) {
  const openThread = useOpenThread();
  if (props.workers.length === 0) return null;
  return (
    <SidebarMenuSub>
      {props.workers.map((worker) => (
        <SidebarMenuSubItem key={`${worker.environmentId}:${worker.id}`}>
          <SidebarMenuSubButton
            size="sm"
            isActive={isRouteThread(props.route, worker)}
            render={<button type="button" onClick={() => openThread(worker)} />}
          >
            <StatusDot thread={worker} />
            <span>{worker.title}</span>
          </SidebarMenuSubButton>
        </SidebarMenuSubItem>
      ))}
    </SidebarMenuSub>
  );
}

function CaptainRow(props: { captain: Captain; route: RouteThread | null }) {
  const { captain, route } = props;
  const openThread = useOpenThread();
  const [toggled, setToggled] = useState<boolean | null>(null);
  const isSuper = captain.level === "super";
  const holdsRoute = containsRoute(captain, route);
  const expanded = toggled ?? holdsRoute;
  const openLead = () => {
    if (captain.lead !== null) openThread(captain.lead);
  };
  return (
    <SidebarMenuItem className="relative">
      <SidebarMenuButton
        isActive={captain.lead !== null && isRouteThread(route, captain.lead)}
        aria-disabled={captain.lead === null}
        {...(captain.lead === null ? { tooltip: `No thread named ${captain.name}` } : {})}
        render={<button type="button" onClick={openLead} />}
      >
        <CaptainAvatar captain={captain} />
        <span className="min-w-0 flex-1 truncate">{captain.name}</span>
        {captain.lead === null ? null : <StatusDot thread={captain.lead} />}
        <NeedsYouBadge count={needsYouCount(captain)} />
        {isSuper ? <span aria-hidden className="w-5 shrink-0" /> : null}
      </SidebarMenuButton>
      {isSuper ? (
        <button
          type="button"
          aria-label={expanded ? `Collapse ${captain.name}` : `Expand ${captain.name}`}
          aria-expanded={expanded}
          onClick={() => setToggled(!expanded)}
          className="absolute top-1.5 right-1 flex size-5 items-center justify-center rounded-sm text-sidebar-muted-foreground hover:text-sidebar-foreground"
        >
          <ChevronRightIcon
            aria-hidden
            className={cn("size-3.5 transition-transform", expanded && "rotate-90")}
          />
        </button>
      ) : null}
      {isSuper && expanded ? (
        <SidebarMenu className="ps-3">
          {captain.nested.map((nested) => (
            <CaptainRow key={nested.key} captain={nested} route={route} />
          ))}
        </SidebarMenu>
      ) : null}
      {holdsRoute ? <WorkerRows workers={captain.workers} route={route} /> : null}
    </SidebarMenuItem>
  );
}

function OtherThreads(props: {
  threads: ReadonlyArray<EnvironmentThreadShell>;
  route: RouteThread | null;
}) {
  const [toggled, setToggled] = useState<boolean | null>(null);
  const routeIsHere = props.threads.some((thread) => isRouteThread(props.route, thread));
  const expanded = toggled ?? routeIsHere;
  return (
    <section aria-label="Other threads" className="flex flex-col gap-1">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setToggled(!expanded)}
        className="flex items-center gap-1 px-2 text-xs font-medium text-sidebar-muted-foreground hover:text-sidebar-foreground"
      >
        <ChevronRightIcon
          aria-hidden
          className={cn("size-3 transition-transform", expanded && "rotate-90")}
        />
        Other threads
        <span className="tabular-nums">{props.threads.length}</span>
      </button>
      {expanded ? (
        <WorkerRows workers={props.threads.slice(0, OTHER_THREADS_SHOWN)} route={props.route} />
      ) : null}
    </section>
  );
}

function CrewSections({ crew, route }: { crew: Crew; route: RouteThread | null }) {
  const accounts = useAccountUsage();
  const shownBoundaries = crew.sections.map((section) => section.boundary);
  return (
    <>
      {crew.sections.map((section) => (
        <section
          key={section.boundary}
          aria-label={BOUNDARY_LABEL[section.boundary]}
          className="flex flex-col gap-1"
        >
          <h2 className="px-2 text-xs font-medium text-sidebar-muted-foreground">
            {BOUNDARY_LABEL[section.boundary]}
          </h2>
          <AccountUsageRows
            accounts={accountsInSection({
              accounts,
              boundary: section.boundary,
              shownBoundaries,
            })}
          />
          <SidebarMenu>
            {section.captains.map((captain) => (
              <CaptainRow key={captain.key} captain={captain} route={route} />
            ))}
          </SidebarMenu>
        </section>
      ))}
    </>
  );
}

export function CrewSidebar() {
  const crew = useAtomValue(crewAtom);
  const route = useRouteThread();
  return (
    <nav aria-label="Crew" className="flex flex-col gap-4 pt-3">
      <CrewSections crew={crew} route={route} />
      {crew.unplaced.length > 0 ? <OtherThreads threads={crew.unplaced} route={route} /> : null}
    </nav>
  );
}
