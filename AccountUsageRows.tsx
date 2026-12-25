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
  usageAccounts,
  type AccountUsage,
  type UsageLevel,
  type WindowUsage,
} from "./AccountUsage";
import { environmentBoundary } from "./environmentBoundaries";

const LEVEL_TEXT: Readonly<Record<UsageLevel, string>> = {
  fine: "text-sidebar-foreground",
  nearlyUsed: "text-warning-foreground",
  usedUp: "text-destructive-foreground",
};

const LEVEL_BAR: Readonly<Record<UsageLevel, string>> = {
  fine: "bg-sidebar-foreground/70",
  nearlyUsed: "bg-warning",
  usedUp: "bg-destructive",
};

const usedText = ({ level, usedPercent }: WindowUsage): string =>
  level === "usedUp" ? "Used up" : `${usedPercent}%`;

const windowSummary = (account: AccountUsage, window: WindowUsage): string =>
  [
    `${account.name}, ${window.label}: ${usedText(window)}${window.level === "usedUp" ? "" : " used"}`,
    ...(window.evenPacePercent === null
      ? []
      : [`even spending would be ${window.evenPacePercent}% by now`]),
    ...(window.resetsIn === null ? [] : [`time to reset: ${window.resetsIn}`]),
  ].join(", ");

const readableAccent = (accentColor: string | undefined): string | undefined => {
  const accent = normalizeProviderAccentColor(accentColor);
  return accent === undefined
    ? undefined
    : `color-mix(in oklab, ${accent} 65%, var(--sidebar-foreground))`;
};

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

export function useAccountUsage(): ReadonlyArray<AccountUsage> {
  const minute = useNowMinute();
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  useFreshLimits();
  return usageAccounts({
    presentations,
    environmentBoundaries: environmentBoundary,
    now: Date.parse(`${minute}:00.000Z`),
  });
}

function AccountName({ account }: { account: AccountUsage }) {
  return (
    <span
      className="min-w-0 truncate text-xs text-sidebar-foreground"
      style={{ color: readableAccent(account.accentColor) }}
    >
      {account.name}
    </span>
  );
}

function Underline({ window }: { window: WindowUsage }) {
  return (
    <span
      aria-hidden
      className="absolute inset-x-0 bottom-0.5 h-[3px] overflow-hidden rounded-full bg-sidebar-foreground/15"
    >
      <span
        className={cn("absolute inset-y-0 left-0 rounded-full", LEVEL_BAR[window.level])}
        style={{ width: `${window.usedPercent}%`, minWidth: window.usedPercent > 0 ? 3 : 0 }}
      />
      {window.evenPacePercent === null ? null : (
        <span
          className="absolute inset-y-0 w-0.5 bg-sidebar-muted-foreground"
          style={{ left: `min(${window.evenPacePercent}%, calc(100% - 2px))` }}
        />
      )}
    </span>
  );
}

function WindowRow(props: { account: AccountUsage; window: WindowUsage; named: boolean }) {
  const { account, window, named } = props;
  return (
    <span
      role="img"
      aria-label={windowSummary(account, window)}
      className="relative grid h-6 grid-cols-[minmax(0,1fr)_2.25rem_3rem_3.25rem] items-center gap-1 pb-1 text-2xs whitespace-nowrap tabular-nums"
    >
      {named ? <AccountName account={account} /> : <span />}
      <span className="truncate text-sidebar-muted-foreground">{window.shortLabel}</span>
      <span className={cn("text-right font-medium", LEVEL_TEXT[window.level])}>
        {usedText(window)}
      </span>
      <span className="text-right text-sidebar-muted-foreground">{window.resetsIn}</span>
      <Underline window={window} />
    </span>
  );
}

function AccountRows({ account }: { account: AccountUsage }) {
  return (
    <span className="flex flex-col">
      {account.problem === null ? null : (
        <span className="flex h-6 items-center justify-between gap-2 text-2xs whitespace-nowrap">
          <AccountName account={account} />
          <span className="min-w-0 truncate text-warning-foreground">{account.problem}</span>
        </span>
      )}
      {account.windows.map((window, index) => (
        <WindowRow
          key={window.id}
          account={account}
          window={window}
          named={index === 0 && account.problem === null}
        />
      ))}
    </span>
  );
}

export function AccountUsageRows({ accounts }: { accounts: ReadonlyArray<AccountUsage> }) {
  const navigate = useNavigate();
  if (accounts.length === 0) return null;
  return (
    <div className="mx-2 mb-1 border-b border-sidebar-border pb-2">
      <button
        type="button"
        onClick={() => void navigate({ to: "/usage" })}
        className="flex w-full cursor-pointer flex-col rounded-sm text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
      >
        {accounts.map((account) => (
          <AccountRows key={account.key} account={account} />
        ))}
      </button>
    </div>
  );
}
