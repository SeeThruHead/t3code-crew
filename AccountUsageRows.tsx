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
  type LimitWarning,
  type UsageLevel,
  type WeekUsage,
} from "./AccountUsage";
import { environmentBoundary } from "./environmentBoundaries";

const LEVEL_TEXT: Readonly<Record<UsageLevel, string>> = {
  fine: "text-sidebar-foreground",
  nearlyUsed: "text-warning-foreground",
  usedUp: "text-destructive-foreground",
};

const LEVEL_BAR: Readonly<Record<UsageLevel, string>> = {
  fine: "color-mix(in srgb, var(--sidebar-foreground) 70%, transparent)",
  nearlyUsed: "var(--warning)",
  usedUp: "var(--destructive)",
};

const usedText = ({ level, usedPercent }: WeekUsage): string =>
  level === "usedUp" ? "Used up" : `${usedPercent}%`;

const weekSummary = (week: WeekUsage): string =>
  [
    `${week.name}, this week: ${usedText(week)}${week.level === "usedUp" ? "" : " used"}`,
    ...(week.evenPacePercent === null
      ? []
      : [`even spending would be ${week.evenPacePercent}% by now`]),
    ...(week.resetsIn === null ? [] : [`time to reset: ${week.resetsIn}`]),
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

function AccountName({ name, accentColor }: { name: string; accentColor: string | undefined }) {
  return (
    <span
      className="min-w-0 truncate text-xs text-sidebar-foreground"
      style={{ color: readableAccent(accentColor) }}
    >
      {name}
    </span>
  );
}

function Underline({ week }: { week: WeekUsage }) {
  return (
    <span
      aria-hidden
      className="absolute inset-x-0 overflow-hidden rounded-full"
      style={{
        bottom: 2,
        height: 3,
        backgroundColor: "color-mix(in srgb, var(--sidebar-foreground) 15%, transparent)",
      }}
    >
      <span
        className="absolute inset-y-0 left-0 rounded-full"
        style={{
          width: `${week.usedPercent}%`,
          minWidth: week.usedPercent > 0 ? 3 : 0,
          backgroundColor: LEVEL_BAR[week.level],
        }}
      />
      {week.evenPacePercent === null ? null : (
        <span
          className="absolute inset-y-0"
          style={{
            width: 2,
            left: `min(${week.evenPacePercent}%, calc(100% - 2px))`,
            backgroundColor: "var(--sidebar-muted-foreground)",
          }}
        />
      )}
    </span>
  );
}

const ROW_CLASS = "grid items-center gap-1 text-2xs whitespace-nowrap";
const ROW_COLUMNS = { gridTemplateColumns: "minmax(0, 1fr) 4rem 3.25rem" };

function ColumnNames() {
  return (
    <span
      aria-hidden
      className={cn(ROW_CLASS, "text-sidebar-muted-foreground")}
      style={ROW_COLUMNS}
    >
      <span />
      <span className="text-right">This week</span>
      <span className="text-right">Resets in</span>
    </span>
  );
}

function WeekRow({ account, week }: { account: AccountUsage; week: WeekUsage }) {
  return (
    <span
      role="img"
      aria-label={weekSummary(week)}
      className={cn(ROW_CLASS, "relative h-6 pb-1 tabular-nums")}
      style={ROW_COLUMNS}
    >
      <AccountName name={week.name} accentColor={account.accentColor} />
      <span className={cn("text-right font-medium", LEVEL_TEXT[week.level])}>{usedText(week)}</span>
      <span className="text-right text-sidebar-muted-foreground">{week.resetsIn}</span>
      <Underline week={week} />
    </span>
  );
}

function NamedNote(props: { account: AccountUsage; text: string }) {
  return (
    <span className="flex h-6 items-center justify-between gap-2 text-2xs whitespace-nowrap">
      <AccountName name={props.account.name} accentColor={props.account.accentColor} />
      <span className="min-w-0 truncate text-warning-foreground">{props.text}</span>
    </span>
  );
}

function WarningRow({ warning }: { warning: LimitWarning }) {
  return (
    <span className={cn("truncate pb-1 text-2xs tabular-nums", LEVEL_TEXT[warning.level])}>
      {warning.text}
    </span>
  );
}

const noteFor = (account: AccountUsage): string | null => {
  if (account.problem !== null) return account.problem;
  return account.weeks.length === 0 ? "No weekly limit" : null;
};

function AccountRows({ account }: { account: AccountUsage }) {
  const note = noteFor(account);
  return (
    <span className="flex flex-col">
      {note === null ? null : <NamedNote account={account} text={note} />}
      {account.weeks.map((week) => (
        <WeekRow key={week.id} account={account} week={week} />
      ))}
      {account.warnings.map((warning) => (
        <WarningRow key={warning.id} warning={warning} />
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
        <ColumnNames />
        {accounts.map((account) => (
          <AccountRows key={account.key} account={account} />
        ))}
      </button>
    </div>
  );
}
