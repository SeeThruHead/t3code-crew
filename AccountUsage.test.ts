import type { EnvironmentId, ServerProvider } from "@t3tools/contracts";
import type { LimitPresentations } from "@t3tools/shared/usageLimits";
import { describe, expect, it } from "vite-plus/test";

import { accountsInSection, usageAccounts } from "./AccountUsage";
import type { Boundary } from "./TeamConfig";

const NOW = Date.parse("2026-12-23T19:00:00.000Z");

type LoginInput = {
  readonly name: string;
  readonly email?: string;
  readonly driver?: string;
  readonly enabled?: boolean;
  readonly auth?: string;
  readonly checkedAt?: string;
  readonly weekly?: number;
  readonly fable?: number;
  readonly fiveHour?: number;
  readonly resetsAt?: string;
  readonly failed?: boolean;
};

const limits = (input: LoginInput) => ({
  checkedAt: input.checkedAt ?? "2026-12-23T18:58:00.000Z",
  windows: [
    ...(input.fiveHour === undefined
      ? []
      : [
          {
            id: "primary",
            kind: "session",
            label: "Session",
            windowDurationMins: 300,
            usedPercent: input.fiveHour,
            resetsAt: "2026-12-23T23:14:00.000Z",
          },
        ]),
    {
      id: "seven_day",
      kind: "weekly",
      label: "Weekly",
      windowDurationMins: 10_080,
      usedPercent: input.weekly ?? 0,
      resetsAt: input.resetsAt ?? "2026-12-27T07:00:00.000Z",
    },
    {
      id: "seven_day_fable",
      kind: "weekly",
      label: "Weekly · Fable",
      windowDurationMins: 10_080,
      usedPercent: input.fable ?? 0,
      resetsAt: input.resetsAt ?? "2026-12-27T07:00:00.000Z",
    },
  ],
  ...(input.failed ? { unavailable: { reason: "probeFailed" } } : {}),
});

const login = (input: LoginInput): ServerProvider =>
  ({
    instanceId: input.name,
    driver: input.driver ?? "claudeAgent",
    displayName: input.name,
    enabled: input.enabled ?? true,
    auth: { status: input.auth ?? "authenticated", email: input.email },
    usageLimits: input.weekly === undefined ? undefined : limits(input),
  }) as unknown as ServerProvider;

const machines = (
  ...providersByMachine: ReadonlyArray<ReadonlyArray<ServerProvider>>
): LimitPresentations =>
  new Map(
    providersByMachine.map((providers, index) => [
      `env-${index}` as EnvironmentId,
      { entry: { target: { label: `machine ${index}` } }, serverConfig: { providers } },
    ]),
  );

const BOUNDARY_BY_MACHINE: Readonly<Record<string, Boundary>> = {
  "env-0": "work",
  "env-1": "home",
};

const accountsOn = (presentations: LimitPresentations, now: number) =>
  usageAccounts({
    presentations,
    environmentBoundaries: (environmentId) => BOUNDARY_BY_MACHINE[environmentId] ?? null,
    now,
  });

const ONE = "one@example.com";
const TWO = "two@example.com";

describe("usageAccounts", () => {
  it("shows one row per account, however many workers and machines use it", () => {
    const accounts = accountsOn(
      machines(
        [
          login({ name: "Worker 2", email: TWO, weekly: 40 }),
          login({ name: "Worker 1", email: ONE, weekly: 2 }),
          login({ name: "Account 1", email: ONE, weekly: 2 }),
          login({ name: "Account 2", email: TWO, weekly: 40 }),
        ],
        [login({ name: "Account 1", email: "One@Example.com", weekly: 2 })],
      ),
      NOW,
    );
    expect(accounts.map(({ name, weeks }) => [name, weeks[0]?.usedPercent])).toEqual([
      ["Account 1", 2],
      ["Account 2", 40],
    ]);
  });

  it("takes the newest reading, not an old one that said the account was used up", () => {
    const [account] = accountsOn(
      machines(
        [
          login({
            name: "Account 1",
            email: ONE,
            weekly: 100,
            checkedAt: "2026-12-23T11:00:00.000Z",
          }),
        ],
        [login({ name: "Worker 1", email: ONE, weekly: 2 })],
      ),
      NOW,
    );
    expect(account?.weeks[0]?.usedPercent).toBe(2);
    expect(account?.problem).toBeNull();
  });

  it("says how old a reading is once it is stale", () => {
    const [account] = accountsOn(
      machines([
        login({
          name: "Account 1",
          email: ONE,
          weekly: 100,
          checkedAt: "2026-12-23T11:00:00.000Z",
        }),
      ]),
      NOW,
    );
    expect(account?.problem).toBe("Read 8h ago");
  });

  it("does not call an account used up after its window has reset", () => {
    const [account] = accountsOn(
      machines([
        login({
          name: "Account 1",
          email: ONE,
          weekly: 100,
          resetsAt: "2026-12-23T18:59:00.000Z",
        }),
      ]),
      NOW,
    );
    expect(account?.weeks[0]).toMatchObject({ usedPercent: 0, level: "fine" });
  });

  it("keeps an account it cannot read on screen, with the reason", () => {
    const accounts = accountsOn(
      machines([
        login({ name: "Account 1", email: ONE }),
        login({ name: "Account 2", email: TWO, weekly: 50, failed: true }),
        login({ name: "Account 3", auth: "unauthenticated" }),
      ]),
      NOW,
    );
    expect(accounts.map(({ name, weeks, problem }) => [name, weeks.length, problem])).toEqual([
      ["Account 1", 0, "Not read yet"],
      ["Account 2", 0, "Could not read limits."],
      ["Account 3", 0, "Signed out"],
    ]);
  });

  it("marks where even spending would be, and how close to the limit it is", () => {
    const levels = [89, 90, 100].map((weekly) => {
      const [account] = accountsOn(
        machines([login({ name: "Account 1", email: ONE, weekly })]),
        NOW,
      );
      return account?.weeks[0];
    });
    expect(levels.map((window) => window?.level)).toEqual(["fine", "nearlyUsed", "usedUp"]);
    expect(levels[0]?.evenPacePercent).toBe(50);
  });

  it("shows the Fable limit only once some of it is used", () => {
    const labels = [0, 5].map((fable) =>
      accountsOn(
        machines([login({ name: "Account 1", email: ONE, weekly: 2, fable })]),
        NOW,
      )[0]?.weeks.map((week) => week.name),
    );
    expect(labels).toEqual([["Account 1"], ["Account 1", "Account 1 Fable"]]);
  });

  it("names every line, with the time left until it resets", () => {
    const [account] = accountsOn(
      machines([login({ name: "Account 1", email: ONE, weekly: 2, fable: 5 })]),
      NOW,
    );
    expect(account?.weeks.map(({ name, resetsIn }) => [name, resetsIn])).toEqual([
      ["Account 1", "3d 12h"],
      ["Account 1 Fable", "3d 12h"],
    ]);
  });

  it("draws only weeks, and mentions a shorter limit once it is nearly used", () => {
    const shown = [89, 99, 100].map((fiveHour) => {
      const [account] = accountsOn(
        machines([login({ name: "Codex", driver: "codex", weekly: 16, fiveHour })]),
        NOW,
      );
      return [
        account?.weeks.map(({ name, usedPercent }) => [name, usedPercent]),
        account?.warnings.map(({ text }) => text),
      ];
    });
    expect(shown).toEqual([
      [[["Codex", 16]], []],
      [[["Codex", 16]], ["5-hour limit 99%, resets in 4h 14m"]],
      [[["Codex", 16]], ["5-hour limit used up, resets in 4h 14m"]],
    ]);
  });

  it("shows Codex next to Claude, and leaves out providers with no usage and switched-off logins", () => {
    const accounts = accountsOn(
      machines([
        login({ name: "", driver: "codex", email: ONE, weekly: 10 }),
        login({ name: "Account 1", email: ONE, weekly: 10 }),
        login({ name: "OpenCode", driver: "opencode", weekly: 10 }),
        login({ name: "Old", email: TWO, enabled: false, weekly: 10 }),
      ]),
      NOW,
    );
    expect(accounts.map(({ name }) => name)).toEqual(["Account 1", "Codex"]);
  });

  it("puts each account under the side of the machine it is signed in on", () => {
    const accounts = accountsOn(
      machines(
        [login({ name: "Work Claude", email: ONE, weekly: 1 })],
        [login({ name: "Home Claude", email: TWO, weekly: 1 })],
        [login({ name: "Unknown machine", weekly: 1 })],
      ),
      NOW,
    );
    const namesUnder = (boundary: Boundary, shownBoundaries: ReadonlyArray<Boundary>) =>
      accountsInSection({ accounts, boundary, shownBoundaries }).map(({ name }) => name);
    expect(namesUnder("work", ["work", "home"])).toEqual(["Unknown machine", "Work Claude"]);
    expect(namesUnder("home", ["work", "home"])).toEqual(["Home Claude"]);
    expect(namesUnder("work", ["work"])).toEqual(["Home Claude", "Unknown machine", "Work Claude"]);
  });
});
