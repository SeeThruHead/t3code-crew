import { useAtomValue } from "@effect/atom-react";

import type { PluginChatHeaderProps } from "~/plugins/api";
import { cn } from "~/lib/utils";

import { captainOfThread, leadsThread } from "./Crew";
import { CaptainAvatar, NeedsYouBadge, needsYouCount, useOpenThread } from "./CrewParts";
import { crewAtom } from "./crewAtom";

export function CrewHeader(props: PluginChatHeaderProps) {
  const crew = useAtomValue(crewAtom);
  const openThread = useOpenThread();
  const thread = { environmentId: props.environmentId, id: props.threadId };
  const captain = captainOfThread(crew, thread);
  if (captain === null) return null;
  const lead = captain.lead;
  const onLead = leadsThread(captain, thread);
  return (
    <button
      type="button"
      disabled={lead === null || onLead}
      onClick={() => {
        if (lead !== null) openThread(lead);
      }}
      className={cn(
        "flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm font-medium",
        onLead ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      <CaptainAvatar captain={captain} />
      <span>{captain.name}</span>
      <NeedsYouBadge count={needsYouCount(captain)} />
    </button>
  );
}
