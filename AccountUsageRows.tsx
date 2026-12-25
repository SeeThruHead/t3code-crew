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

const LEVEL_BAR: Readonly<Record<UsageLevel, string | undefined>> = {
  fine: undefined,
  nearlyUsed: "var(--warning)",
  usedUp: "var(--destructive)",
};

const usedText = ({ level, usedPercent }: WindowUsage): string =>
  level === "usedUp" ? "Used up" : `${usedPercent}%`;

const windowSummary = (account: AccountUsage, window: WindowUsage): string =>
  [
    `${account.name}, ${window.label}: ${usedText(window)} used`,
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

function UsageBar({ account, window }: { account: AccountUsage; window: WindowUsage }) {
  const color = LEVEL_BAR[window.level] ?? normalizeProviderAccentColor(account.accentColor);
  return (
    <span
      role="img"
      aria-label={windowSummary(account, window)}
      className="relative block rounded-full text-sidebar-foreground"
      style={{ height: 3, backgroundColor: "color-mix(in srgb, currentColor 14%, transparent)" }}
    >
      <span
        className="absolute inset-y-0 left-0 rounded-full"
        style={{
          width: `${window.usedPercent}%`,
          minWidth: window.usedPercent > 0 ? 3 : 0,
          backgroundColor: color ?? "currentColor",
        }}
      />
      {window.evenPacePercent === null ? null : (
        <span
          className="absolute"
          style={{
            top: -2,
            bottom: -2,
            width: 1,
            left: `clamp(0px, calc(${window.evenPacePercent}% - 0.5px), calc(100% - 1px))`,
            backgroundColor: "currentColor",
          }}
        />
      )}
    </span>
  );
}

function WindowCell({ account, window }: { account: AccountUsage; window: WindowUsage }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="flex items-baseline gap-1 text-[11px] leading-none tabular-nums">
        <span className={cn("font-medium", LEVEL_TEXT[window.level])}>{usedText(window)}</span>
        <span className="min-w-0 truncate text-sidebar-muted-foreground">{window.label}</span>
        <span className="ms-auto shrink-0 text-sidebar-muted-foreground">{window.resetsIn}</span>
      </span>
      <UsageBar account={account} window={window} />
    </span>
  );
}

function AccountRow({ account }: { account: AccountUsage }) {
  return (
    <span className="grid grid-cols-[4.5rem_1fr] items-end gap-2">
      <span className="truncate text-xs leading-none text-sidebar-foreground">{account.name}</span>
      <span className="flex min-w-0 flex-col gap-1">
        {account.windows.length === 0 ? null : (
          <span className="flex gap-2">
            {account.windows.map((window) => (
              <WindowCell key={window.id} account={account} window={window} />
            ))}
          </span>
        )}
        {account.problem === null ? null : (
          <span className="truncate text-[11px] leading-none text-warning-foreground">
            {account.problem}
          </span>
        )}
      </span>
    </span>
  );
}

export function AccountUsageRows({ accounts }: { accounts: ReadonlyArray<AccountUsage> }) {
  const navigate = useNavigate();
  if (accounts.length === 0) return null;
  return (
    <button
      type="button"
      onClick={() => void navigate({ to: "/usage" })}
      className="flex w-full cursor-pointer flex-col gap-2 rounded-md px-2 py-1.5 text-left hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden focus-visible:ring-inset"
    >
      {accounts.map((account) => (
        <AccountRow key={account.key} account={account} />
      ))}
    </button>
  );
}
