import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { describe, expect, it } from "vite-plus/test";

import { buildCrew, captainOfThread, type ConfiguredProject } from "./Crew";
import type { TeamConfig } from "./TeamConfig";

const HOME = "env-home" as EnvironmentId;
const WORK = "env-work" as EnvironmentId;

const project = (input: {
  readonly id: string;
  readonly root: string;
  readonly environmentId?: EnvironmentId;
}): EnvironmentProject =>
  ({
    id: input.id as ProjectId,
    environmentId: input.environmentId ?? HOME,
    workspaceRoot: input.root,
    title: input.id,
  }) as EnvironmentProject;

const thread = (input: {
  readonly id: string;
  readonly title: string;
  readonly projectId: string;
  readonly parent?: string;
  readonly environmentId?: EnvironmentId;
  readonly settled?: boolean;
  readonly updatedAt?: string;
}): EnvironmentThreadShell =>
  ({
    id: input.id as ThreadId,
    environmentId: input.environmentId ?? HOME,
    projectId: input.projectId as ProjectId,
    title: input.title,
    lineage: {
      parentThreadId: (input.parent ?? null) as ThreadId | null,
      relationshipToParent: input.parent === undefined ? null : "subagent",
      rootThreadId: (input.parent ?? input.id) as ThreadId,
    },
    archivedAt: null,
    deletedAt: null,
    pinnedAt: null,
    settledAt: input.settled ? "2026-12-12T00:00:00.000Z" : null,
    settledOverride: null,
    updatedAt: input.updatedAt ?? "2026-12-12T00:00:00.000Z",
  }) as unknown as EnvironmentThreadShell;

const configured = (p: EnvironmentProject, config: TeamConfig): ConfiguredProject => ({
  project: p,
  config,
});

const code = project({ id: "code", root: "/home/sth/code" });
const storm = project({ id: "storm", root: "/home/sth/code/storm" });
const work = project({ id: "acme", root: "/Users/sth/acme", environmentId: WORK });

const chief = thread({ id: "chief", title: "chief-of-staff", projectId: "code" });
const effectUi = thread({ id: "effect-ui", title: "effect-ui", projectId: "code" });
const t3code = thread({ id: "t3code", title: "t3code", projectId: "code" });
const floorplan = thread({
  id: "floorplan",
  title: "Floorplan to Effect UI",
  projectId: "code",
  parent: "effect-ui",
});
const stormLead = thread({ id: "storm-lead", title: "storm", projectId: "storm" });
const stormWorker = thread({ id: "storm-worker", title: "Fix the log", projectId: "storm" });
const topMac = thread({ id: "top-mac", title: "top-mac", projectId: "acme", environmentId: WORK });
const stray = thread({ id: "stray", title: "Old idea", projectId: "elsewhere" });

const chiefConfig: TeamConfig = {
  level: "super",
  lead: "chief-of-staff",
  avatar: "🎩",
  boundary: "home",
  nests: ["t3code", "~/code/storm", "effect-ui"],
  promoted: ["t3code"],
};

const crew = buildCrew({
  configured: [
    configured(code, chiefConfig),
    configured(storm, { level: "orchestrator", lead: "storm", avatar: "⛈️" }),
    configured(work, { level: "orchestrator", lead: "top-mac", boundary: "work" }),
  ],
  threads: [chief, effectUi, t3code, floorplan, stormLead, stormWorker, topMac, stray],
});

const names = (captains: ReadonlyArray<{ readonly name: string }>) =>
  captains.map((captain) => captain.name);

describe("buildCrew", () => {
  it("puts home captains before work captains, with promoted leads beside the super", () => {
    expect(crew.sections.map((section) => section.boundary)).toEqual(["home", "work"]);
    expect(names(crew.sections[0]?.captains ?? [])).toEqual(["chief-of-staff", "t3code"]);
    expect(names(crew.sections[1]?.captains ?? [])).toEqual(["top-mac"]);
  });

  it("puts the section of the machine you are at on top", () => {
    const atWork = buildCrew({
      configured: [
        configured(code, chiefConfig),
        configured(work, { level: "orchestrator", lead: "top-mac", boundary: "work" }),
      ],
      threads: [chief, topMac],
      localBoundary: "work",
    });
    expect(atWork.sections.map((section) => section.boundary)).toEqual(["work", "home"]);
  });

  it("nests the leads a super lists, except promoted ones, by name or by folder", () => {
    const chiefCaptain = crew.sections[0]?.captains[0];
    expect(names(chiefCaptain?.nested ?? [])).toEqual(["storm", "effect-ui"]);
    expect(chiefCaptain?.nested[0]?.avatar).toBe("⛈️");
  });

  it("gives a delegated worker only to the lead that spawned it", () => {
    const chiefCaptain = crew.sections[0]?.captains[0];
    expect(chiefCaptain?.workers).toEqual([]);
    expect(captainOfThread(crew, floorplan)?.name).toBe("effect-ui");
  });

  it("gives a project's other threads to that project's captain", () => {
    expect(captainOfThread(crew, stormWorker)?.name).toBe("storm");
  });

  it("leaves threads no captain claims for the other-threads list", () => {
    expect(crew.unplaced.map((each) => each.id)).toEqual(["stray"]);
  });

  it("without any config, makes captains of project-named and pinned threads on that machine's side", () => {
    const billing = project({ id: "billing", root: "/Users/sth/billing", environmentId: WORK });
    const billingLead = thread({
      id: "billing-lead",
      title: "billing",
      projectId: "billing",
      environmentId: WORK,
    });
    const billingWorker = thread({
      id: "billing-worker",
      title: "Invoice rounding",
      projectId: "billing",
      environmentId: WORK,
    });
    const pinnedTopMac = { ...topMac, pinnedAt: "2026-12-12T00:00:00.000Z" };
    const unconfigured = buildCrew({
      configured: [],
      projects: [billing],
      threads: [billingLead, billingWorker, pinnedTopMac],
      environmentBoundaries: (environmentId) => (environmentId === WORK ? "work" : null),
    });
    expect(unconfigured.sections.map((section) => section.boundary)).toEqual(["work"]);
    expect(names(unconfigured.sections[0]?.captains ?? [])).toEqual(["billing", "top-mac"]);
    expect(captainOfThread(unconfigured, billingWorker)?.name).toBe("billing");
  });

  it("drops settled threads from workers", () => {
    const settledCrew = buildCrew({
      configured: [configured(storm, { level: "orchestrator", lead: "storm" })],
      threads: [stormLead, { ...stormWorker, settledAt: "2026-12-12T01:00:00.000Z" }],
    });
    expect(settledCrew.sections[0]?.captains[0]?.workers).toEqual([]);
  });
});
