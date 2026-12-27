import type {
  EnvironmentId,
  ServerProvider,
  ServerProviderUsageLimits,
  ServerProviderUsageWindow,
} from "@t3tools/contracts";
import { elapsedShare, resetCountdown, type LimitPresentations } from "@t3tools/shared/usageLimits";
import { formatDuration, limitsNotice } from "@t3tools/shared/usageLimitsCopy";

import type { EnvironmentBoundaries } from "./Crew";
import type { Boundary } from "./TeamConfig";

const MINUTE_MS = 60_000;
const STALE_AFTER_MS = 15 * MINUTE_MS;
const NEARLY_USED_PERCENT = 90;

const DRIVER_NAMES: ReadonlyArray<readonly [driver: string, name: string]> = [
  ["claudeAgent", "Claude"],
  ["codex", "Codex"],
  ["antigravity", "Antigravity"],
];

export type UsageLevel = "fine" | "nearlyUsed" | "usedUp";

export type WeekUsage = {
  readonly id: string;
  readonly name: string;
  readonly usedPercent: number;
  readonly evenPacePercent: number | null;
  readonly level: UsageLevel;
  readonly resetsIn: string | null;
};

export type LimitWarning = {
  readonly id: string;
  readonly text: string;
  readonly level: UsageLevel;
};

export type AccountUsage = {
  readonly key: string;
  readonly name: string;
  readonly boundary: Boundary | null;
  readonly accentColor: string | undefined;
  readonly weeks: ReadonlyArray<WeekUsage>;
  readonly warnings: ReadonlyArray<LimitWarning>;
  readonly problem: string | null;
};

type Login = {
  readonly accountKey: string;
  readonly name: string;
  readonly driverRank: number;
  readonly environmentId: EnvironmentId;
  readonly provider: ServerProvider;
};

type ReadLimits = { readonly checkedAtMs: number; readonly limits: ServerProviderUsageLimits };

const driverRank = (provider: ServerProvider): number =>
  DRIVER_NAMES.findIndex(([driver]) => driver === provider.driver);

const driverName = (provider: ServerProvider): string =>
  DRIVER_NAMES.find(([driver]) => driver === provider.driver)?.[1] ?? provider.driver;

const reportsUsage = (provider: ServerProvider): boolean =>
  provider.enabled && driverRank(provider) >= 0;

const usageLevel = (usedPercent: number): UsageLevel => {
  if (usedPercent >= 100) return "usedUp";
  if (usedPercent >= NEARLY_USED_PERCENT) return "nearlyUsed";
  return "fine";
};

const accountKeyOf = (environmentId: EnvironmentId, provider: ServerProvider): string => {
  const email = provider.auth.email?.trim().toLowerCase();
  return email === undefined
    ? `${environmentId}:${provider.instanceId}`
    : `${provider.driver}:${email}`;
};

const loginsOf = (presentations: LimitPresentations): ReadonlyArray<Login> =>
  [...presentations].flatMap(([environmentId, { serverConfig }]) =>
    (serverConfig?.providers ?? []).filter(reportsUsage).map((provider) => ({
      accountKey: accountKeyOf(environmentId, provider),
      name: provider.displayName?.trim() || driverName(provider),
      driverRank: driverRank(provider),
      environmentId,
      provider,
    })),
  );

const readLimits = ({ provider }: Login): ReadonlyArray<ReadLimits> => {
  const limits = provider.usageLimits;
  if (limits === undefined) return [];
  if (limitsNotice(limits) !== null) return [];
  return [{ checkedAtMs: Date.parse(limits.checkedAt), limits }];
};

const newestLimits = (logins: ReadonlyArray<Login>): ReadLimits | null =>
  logins.flatMap(readLimits).toSorted((a, b) => b.checkedAtMs - a.checkedAtMs)[0] ?? null;

const unreadableReason = (logins: ReadonlyArray<Login>): string => {
  if (logins.every(({ provider }) => provider.auth.status === "unauthenticated")) {
    return "Signed out";
  }
  const notices = logins.flatMap(({ provider }) =>
    provider.usageLimits === undefined ? [] : [limitsNotice(provider.usageLimits)],
  );
  return notices.find((notice) => notice !== null) ?? "Not read yet";
};

const ageLabel = (ageMs: number): string => {
  const minutes = Math.floor(ageMs / MINUTE_MS);
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / (60 * 24))}d`;
};

const staleness = (checkedAtMs: number, now: number): string | null => {
  const ageMs = now - checkedAtMs;
  return ageMs > STALE_AFTER_MS ? `Read ${ageLabel(ageMs)} ago` : null;
};

const hasResetSince = (window: ServerProviderUsageWindow, now: number): boolean =>
  window.resetsAt !== undefined && Date.parse(window.resetsAt) <= now;

const usedPercentOf = (window: ServerProviderUsageWindow, now: number): number =>
  hasResetSince(window, now) ? 0 : Math.round(window.usedPercent);

const modelOf = ({ label }: ServerProviderUsageWindow): string | undefined => label.split(" · ")[1];

const isShownWeek = (window: ServerProviderUsageWindow): boolean =>
  window.kind === "weekly" && (modelOf(window) === undefined || window.usedPercent > 0);

const timeToReset = (window: ServerProviderUsageWindow, now: number): string | null => {
  const countdown = resetCountdown(window, now);
  if (countdown === null) return null;
  return countdown.kind === "in" ? formatDuration(countdown.ms) : "now";
};

const weekUsage = (input: {
  readonly accountName: string;
  readonly window: ServerProviderUsageWindow;
  readonly now: number;
}): WeekUsage => {
  const { accountName, window, now } = input;
  const model = modelOf(window);
  const usedPercent = usedPercentOf(window, now);
  const elapsed = elapsedShare(window, now);
  return {
    id: window.id,
    name: model === undefined ? accountName : `${accountName} ${model}`,
    usedPercent,
    evenPacePercent: elapsed === null ? null : Math.round(elapsed * 100),
    level: usageLevel(usedPercent),
    resetsIn: timeToReset(window, now),
  };
};

const limitName = ({ kind, label, windowDurationMins }: ServerProviderUsageWindow): string => {
  if (kind === "session" && windowDurationMins !== undefined) {
    return `${Math.round(windowDurationMins / 60)}-hour limit`;
  }
  return label.endsWith("limit") ? label : `${label} limit`;
};

const limitWarning = (
  window: ServerProviderUsageWindow,
  now: number,
): ReadonlyArray<LimitWarning> => {
  if (window.kind === "weekly") return [];
  const usedPercent = usedPercentOf(window, now);
  const level = usageLevel(usedPercent);
  if (level === "fine") return [];
  const used = level === "usedUp" ? "used up" : `${usedPercent}%`;
  const resetsIn = timeToReset(window, now);
  const reset = resetsIn === null ? "" : `, resets in ${resetsIn}`;
  return [{ id: window.id, text: `${limitName(window)} ${used}${reset}`, level }];
};

const accountUsage = (input: {
  readonly accountKey: string;
  readonly logins: ReadonlyArray<Login>;
  readonly environmentBoundaries: EnvironmentBoundaries;
  readonly now: number;
}): AccountUsage => {
  const [first] = input.logins.toSorted((a, b) => a.name.localeCompare(b.name));
  const newest = newestLimits(input.logins);
  const windows = newest?.limits.windows ?? [];
  const name = first?.name ?? "Account";
  return {
    key: input.accountKey,
    name,
    boundary: first === undefined ? null : input.environmentBoundaries(first.environmentId),
    accentColor: first?.provider.accentColor,
    weeks: windows
      .filter(isShownWeek)
      .map((window) => weekUsage({ accountName: name, window, now: input.now })),
    warnings: windows.flatMap((window) => limitWarning(window, input.now)),
    problem:
      newest === null ? unreadableReason(input.logins) : staleness(newest.checkedAtMs, input.now),
  };
};

const byDriverThenName = (a: Login, b: Login): number =>
  a.driverRank - b.driverRank || a.name.localeCompare(b.name);

export const usageAccounts = (input: {
  readonly presentations: LimitPresentations;
  readonly environmentBoundaries: EnvironmentBoundaries;
  readonly now: number;
}): ReadonlyArray<AccountUsage> => {
  const logins = loginsOf(input.presentations).toSorted(byDriverThenName);
  return [...new Set(logins.map((login) => login.accountKey))].map((accountKey) =>
    accountUsage({
      accountKey,
      logins: logins.filter((login) => login.accountKey === accountKey),
      environmentBoundaries: input.environmentBoundaries,
      now: input.now,
    }),
  );
};

const shownUnder = (
  account: AccountUsage,
  shownBoundaries: ReadonlyArray<Boundary>,
): Boundary | undefined => {
  if (account.boundary === null) return shownBoundaries[0];
  if (!shownBoundaries.includes(account.boundary)) return shownBoundaries[0];
  return account.boundary;
};

export const accountsInSection = (input: {
  readonly accounts: ReadonlyArray<AccountUsage>;
  readonly boundary: Boundary;
  readonly shownBoundaries: ReadonlyArray<Boundary>;
}): ReadonlyArray<AccountUsage> =>
  input.accounts.filter((account) => shownUnder(account, input.shownBoundaries) === input.boundary);
