import { useAtomValue } from "@effect/atom-react";
import { minuteTick } from "@t3tools/client-runtime/clock";
import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import { refreshUsageLimits } from "@t3tools/client-runtime/state/usage";
import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { useNowMinute } from "~/hooks/useNowMinute";
import { cn } from "~/lib/utils";
import { environmentPresentations } from "~/state/presentation";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";

import {
  claudeAccounts,
  type AccountUsage,
  type UsageLevel,
  type WindowUsage,
} from "./ClaudeUsage";

const LEVEL_TEXT: Readonly<Record<UsageLevel, string>> = {
  fine: "text-sidebar-foreground",
  nearlyUsed: "text-warning-foreground",
  usedUp: "text-destructive-foreground",
};

const LEVEL_BAR: Readonly<Record<UsageLevel, string | undefined>> = {
  fine: undefined,
  nearlyUsed: "var(--warning)",
  usedUp: "var(--destructive)",
};

const usedText = ({ level, usedPercent }: WindowUsage): string =>
  level === "usedUp" ? "Used up" : `${usedPercent}% used`;

const windowSummary = (account: AccountUsage, window: WindowUsage): string =>
  [
    `${account.name}, ${window.label}: ${usedText(window)}`,
    ...(window.evenPacePercent === null
      ? []
      : [`even spending would be ${window.evenPacePercent}% by now`]),
    ...(window.resetsIn === null ? [] : [window.resetsIn]),
  ].join(", ");

function useFreshLimits() {
  const presentations = useAtomValue(environmentPresentations.presentationsAtom);
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  useEffect(() => {
    const readConnectedServers = () =>
      presentations.forEach(({ connection, serverConfig }, environmentId) => {
        if (connection.phase !== "connected") return;
        if (serverConfig === null) return;
        void refreshUsageLimits(
          environmentId,
          () => refreshProviders({ environmentId, input: { limitsOnly: true, fresh: false } }),
          true,
        );
      });
    readConnectedServers();
    return minuteTick.subscribe(readConnectedServers);
  }, [presentations, refreshProviders]);
}

function WindowRow({ account, window }: { account: AccountUsage; window: WindowUsage }) {
  const color = LEVEL_BAR[window.level] ?? normalizeProviderAccentColor(account.accentColor);
  return (
    <span className="flex flex-col gap-1">
      <span className="flex items-baseline gap-2 text-xs tabular-nums">
        <span className={cn("font-medium", LEVEL_TEXT[window.level])}>{usedText(window)}</span>
        <span className="min-w-0 truncate text-sidebar-muted-foreground">{window.label}</span>
        <span className="ms-auto shrink-0 text-sidebar-muted-foreground">{window.resetsIn}</span>
      </span>
      <span
        role="img"
        aria-label={windowSummary(account, window)}
        className="relative my-0.5 block rounded-full text-sidebar-foreground"
        style={{
          height: 6,
          backgroundColor: "color-mix(in srgb, currentColor 14%, transparent)",
        }}
      >
        <span
          className="absolute inset-y-0 left-0 rounded-full"
          style={{
            width: `${window.usedPercent}%`,
            minWidth: window.usedPercent > 0 ? 6 : 0,
            backgroundColor: color ?? "currentColor",
          }}
        />
        {window.evenPacePercent === null ? null : (
          <span
            className="absolute rounded-full"
            style={{
              top: -3,
              bottom: -3,
              width: 2,
              left: `clamp(0px, calc(${window.evenPacePercent}% - 1px), calc(100% - 2px))`,
              backgroundColor: "currentColor",
            }}
          />
        )}
      </span>
    </span>
  );
}

function AccountRow({ account }: { account: AccountUsage }) {
  return (
    <span className="flex flex-col gap-1">
      <span className="flex items-baseline gap-2 text-xs">
        <span className="truncate font-medium text-sidebar-foreground">{account.name}</span>
        {account.problem === null ? null : (
          <span className="ms-auto shrink-0 text-warning-foreground">{account.problem}</span>
        )}
      </span>
      {account.windows.map((window) => (
        <WindowRow key={window.id} account={account} window={window} />
      ))}
    </span>
  );
}

export function ClaudeUsagePanel() {
  const minute = useNowMinute();
  const navigate = useNavigate();
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  useFreshLimits();
  const accounts = claudeAccounts(presentations, Date.parse(`${minute}:00.000Z`));
  if (accounts.length === 0) return null;
  return (
    <section
      aria-label="Claude usage"
      className="sticky top-0 z-10 -mx-2 bg-sidebar px-2 pt-3 pb-1"
    >
      <button
        type="button"
        onClick={() => void navigate({ to: "/usage" })}
        className="flex w-full cursor-pointer flex-col gap-3 rounded-lg border border-sidebar-border px-2.5 py-2 text-left hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden focus-visible:ring-inset"
      >
        {accounts.map((account) => (
          <AccountRow key={account.key} account={account} />
        ))}
      </button>
    </section>
  );
}
