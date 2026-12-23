import type { EnvironmentId, ServerProvider } from "@t3tools/contracts";
import type { LimitPresentations } from "@t3tools/shared/usageLimits";
import { describe, expect, it } from "vite-plus/test";

import { claudeAccounts } from "./ClaudeUsage";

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
  readonly resetsAt?: string;
  readonly failed?: boolean;
};

const limits = (input: LoginInput) => ({
  checkedAt: input.checkedAt ?? "2026-12-23T18:58:00.000Z",
  windows: [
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

const ONE = "one@example.com";
const TWO = "two@example.com";

describe("claudeAccounts", () => {
  it("shows one row per account, however many workers and machines use it", () => {
    const accounts = claudeAccounts(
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
    expect(accounts.map(({ name, windows }) => [name, windows[0]?.usedPercent])).toEqual([
      ["Account 1", 2],
      ["Account 2", 40],
    ]);
  });

  it("takes the newest reading, not an old one that said the account was used up", () => {
    const [account] = claudeAccounts(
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
    expect(account?.windows[0]?.usedPercent).toBe(2);
    expect(account?.problem).toBeNull();
  });

  it("says how old a reading is once it is stale", () => {
    const [account] = claudeAccounts(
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
    expect(account?.problem).toBe("Last read 8h ago");
  });

  it("does not call an account used up after its window has reset", () => {
    const [account] = claudeAccounts(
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
    expect(account?.windows[0]).toMatchObject({ usedPercent: 0, level: "fine" });
  });

  it("keeps an account it cannot read on screen, with the reason", () => {
    const accounts = claudeAccounts(
      machines([
        login({ name: "Account 1", email: ONE }),
        login({ name: "Account 2", email: TWO, weekly: 50, failed: true }),
        login({ name: "Account 3", auth: "unauthenticated" }),
      ]),
      NOW,
    );
    expect(accounts.map(({ name, windows, problem }) => [name, windows.length, problem])).toEqual([
      ["Account 1", 0, "Not read yet"],
      ["Account 2", 0, "Could not read limits."],
      ["Account 3", 0, "Signed out"],
    ]);
  });

  it("marks where even spending would be, and how close to the limit it is", () => {
    const levels = [89, 90, 100].map((weekly) => {
      const [account] = claudeAccounts(
        machines([login({ name: "Account 1", email: ONE, weekly })]),
        NOW,
      );
      return account?.windows[0];
    });
    expect(levels.map((window) => window?.level)).toEqual(["fine", "nearlyUsed", "usedUp"]);
    expect(levels[0]?.evenPacePercent).toBe(50);
  });

  it("shows the Fable limit only once some of it is used", () => {
    const labels = [0, 5].map((fable) =>
      claudeAccounts(
        machines([login({ name: "Account 1", email: ONE, weekly: 2, fable })]),
        NOW,
      )[0]?.windows.map((window) => window.label),
    );
    expect(labels).toEqual([["Weekly"], ["Weekly", "Weekly · Fable"]]);
  });

  it("leaves out other providers and switched-off logins", () => {
    const accounts = claudeAccounts(
      machines([
        login({ name: "Codex", driver: "codex", weekly: 10 }),
        login({ name: "Old", email: ONE, enabled: false, weekly: 10 }),
      ]),
      NOW,
    );
    expect(accounts).toEqual([]);
  });
});
