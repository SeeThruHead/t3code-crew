import type {
  ServerProvider,
  ServerProviderUsageLimits,
  ServerProviderUsageWindow,
} from "@t3tools/contracts";
import { elapsedShare, type LimitPresentations } from "@t3tools/shared/usageLimits";
import { formatResetsIn, limitsNotice } from "@t3tools/shared/usageLimitsCopy";

const MINUTE_MS = 60_000;
const STALE_AFTER_MS = 15 * MINUTE_MS;
const NEARLY_USED_PERCENT = 90;

const ALWAYS_SHOWN_WINDOWS: ReadonlySet<string> = new Set(["five_hour", "seven_day"]);

export type UsageLevel = "fine" | "nearlyUsed" | "usedUp";

export type WindowUsage = {
  readonly id: string;
  readonly label: string;
  readonly usedPercent: number;
  readonly evenPacePercent: number | null;
  readonly level: UsageLevel;
  readonly resetsIn: string | null;
};

export type AccountUsage = {
  readonly key: string;
  readonly name: string;
  readonly accentColor: string | undefined;
  readonly windows: ReadonlyArray<WindowUsage>;
  readonly problem: string | null;
};

type Login = {
  readonly accountKey: string;
  readonly name: string;
  readonly provider: ServerProvider;
};

type ReadLimits = { readonly checkedAtMs: number; readonly limits: ServerProviderUsageLimits };

const usageLevel = (usedPercent: number): UsageLevel => {
  if (usedPercent >= 100) return "usedUp";
  if (usedPercent >= NEARLY_USED_PERCENT) return "nearlyUsed";
  return "fine";
};

const claudeLogins = (presentations: LimitPresentations): ReadonlyArray<Login> =>
  [...presentations].flatMap(([environmentId, { serverConfig }]) =>
    (serverConfig?.providers ?? [])
      .filter((provider) => provider.driver === "claudeAgent" && provider.enabled)
      .map((provider) => ({
        accountKey:
          provider.auth.email?.trim().toLowerCase() ?? `${environmentId}:${provider.instanceId}`,
        name: provider.displayName?.trim() || "Claude",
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
  return ageMs > STALE_AFTER_MS ? `Last read ${ageLabel(ageMs)} ago` : null;
};

const isShown = (window: ServerProviderUsageWindow): boolean =>
  ALWAYS_SHOWN_WINDOWS.has(window.id) || window.usedPercent > 0;

const hasResetSince = (window: ServerProviderUsageWindow, now: number): boolean =>
  window.resetsAt !== undefined && Date.parse(window.resetsAt) <= now;

const windowUsage = (window: ServerProviderUsageWindow, now: number): WindowUsage => {
  const usedPercent = hasResetSince(window, now) ? 0 : Math.round(window.usedPercent);
  const elapsed = elapsedShare(window, now);
  return {
    id: window.id,
    label: window.label,
    usedPercent,
    evenPacePercent: elapsed === null ? null : Math.round(elapsed * 100),
    level: usageLevel(usedPercent),
    resetsIn: formatResetsIn(window, now),
  };
};

const accountUsage = (
  accountKey: string,
  logins: ReadonlyArray<Login>,
  now: number,
): AccountUsage => {
  const [first] = logins.toSorted((a, b) => a.name.localeCompare(b.name));
  const newest = newestLimits(logins);
  return {
    key: accountKey,
    name: first?.name ?? "Claude",
    accentColor: first?.provider.accentColor,
    windows:
      newest === null
        ? []
        : newest.limits.windows.filter(isShown).map((window) => windowUsage(window, now)),
    problem: newest === null ? unreadableReason(logins) : staleness(newest.checkedAtMs, now),
  };
};

export const claudeAccounts = (
  presentations: LimitPresentations,
  now: number,
): ReadonlyArray<AccountUsage> => {
  const logins = claudeLogins(presentations);
  return [...new Set(logins.map((login) => login.accountKey))]
    .map((accountKey) =>
      accountUsage(
        accountKey,
        logins.filter((login) => login.accountKey === accountKey),
        now,
      ),
    )
    .toSorted((a, b) => a.name.localeCompare(b.name));
};
