import type { EnvironmentId } from "@t3tools/contracts";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";

import type { Boundary, TeamConfig } from "./TeamConfig";

export type ConfiguredProject = {
  readonly project: EnvironmentProject;
  readonly config: TeamConfig;
};

type CaptainSpec = {
  readonly name: string;
  readonly environmentId: EnvironmentId;
  readonly level: TeamConfig["level"];
  readonly avatar: string | null;
  readonly boundary: Boundary | null;
  readonly project: EnvironmentProject | null;
  readonly nests: ReadonlyArray<string>;
  readonly promoted: ReadonlyArray<string>;
};

export type Captain = {
  readonly key: string;
  readonly name: string;
  readonly avatar: string | null;
  readonly level: TeamConfig["level"];
  readonly boundary: Boundary;
  readonly lead: EnvironmentThreadShell | null;
  readonly workers: ReadonlyArray<EnvironmentThreadShell>;
  readonly nested: ReadonlyArray<Captain>;
};

export type CrewSection = {
  readonly boundary: Boundary;
  readonly captains: ReadonlyArray<Captain>;
};

export type Crew = {
  readonly sections: ReadonlyArray<CrewSection>;
  readonly unplaced: ReadonlyArray<EnvironmentThreadShell>;
};

const BOUNDARY_ORDER: ReadonlyArray<Boundary> = ["home", "work"];

const boundaryOrderFrom = (localBoundary: Boundary): ReadonlyArray<Boundary> => [
  localBoundary,
  ...BOUNDARY_ORDER.filter((boundary) => boundary !== localBoundary),
];

const threadKey = (thread: Pick<EnvironmentThreadShell, "environmentId" | "id">): string =>
  `${thread.environmentId}:${thread.id}`;

const isSettled = (thread: EnvironmentThreadShell): boolean =>
  thread.settledOverride === "settled" ||
  (thread.settledAt !== null && thread.settledOverride !== "active");

const isLive = (thread: EnvironmentThreadShell): boolean =>
  thread.archivedAt === null && thread.deletedAt === null;

const isListed = (thread: EnvironmentThreadShell): boolean => isLive(thread) && !isSettled(thread);

const newestFirst = (left: EnvironmentThreadShell, right: EnvironmentThreadShell): number =>
  right.updatedAt.localeCompare(left.updatedAt);

const isFolderEntry = (entry: string): boolean => entry.startsWith("/") || entry.startsWith("~/");

const namesFolder = (entry: string, workspaceRoot: string): boolean =>
  entry.startsWith("~/") ? workspaceRoot.endsWith(entry.slice(1)) : entry === workspaceRoot;

const specOfProject = ({ project, config }: ConfiguredProject): CaptainSpec => ({
  name: config.lead,
  environmentId: project.environmentId,
  level: config.level,
  avatar: config.avatar ?? null,
  boundary: config.boundary ?? null,
  project,
  nests: config.nests ?? [],
  promoted: config.promoted ?? [],
});

const specOfName = (name: string, environmentId: EnvironmentId): CaptainSpec => ({
  name,
  environmentId,
  level: "orchestrator",
  avatar: null,
  boundary: null,
  project: null,
  nests: [],
  promoted: [],
});

const resolveEntry = (input: {
  readonly entry: string;
  readonly environmentId: EnvironmentId;
  readonly projectSpecs: ReadonlyArray<CaptainSpec>;
}): CaptainSpec =>
  isFolderEntry(input.entry)
    ? (input.projectSpecs.find(
        (spec) =>
          spec.environmentId === input.environmentId &&
          spec.project !== null &&
          namesFolder(input.entry, spec.project.workspaceRoot),
      ) ?? specOfName(input.entry, input.environmentId))
    : (input.projectSpecs.find(
        (spec) => spec.environmentId === input.environmentId && spec.name === input.entry,
      ) ?? specOfName(input.entry, input.environmentId));

const specKey = (spec: Pick<CaptainSpec, "environmentId" | "name">): string =>
  `${spec.environmentId}:${spec.name}`;

const findLead = (
  spec: CaptainSpec,
  threads: ReadonlyArray<EnvironmentThreadShell>,
): EnvironmentThreadShell | null =>
  threads.find(
    (thread) => thread.environmentId === spec.environmentId && thread.title.trim() === spec.name,
  ) ?? null;

const spawnedBy = (thread: EnvironmentThreadShell, lead: EnvironmentThreadShell): boolean =>
  thread.lineage.parentThreadId === lead.id || thread.lineage.rootThreadId === lead.id;

const spawnedByAnotherLead = (input: {
  readonly thread: EnvironmentThreadShell;
  readonly lead: EnvironmentThreadShell | null;
  readonly leadKeys: ReadonlySet<string>;
}): boolean => {
  const parentId = input.thread.lineage.parentThreadId;
  if (parentId === null) return false;
  if (input.lead !== null && parentId === input.lead.id) return false;
  return input.leadKeys.has(`${input.thread.environmentId}:${parentId}`);
};

const belongsTo = (input: {
  readonly thread: EnvironmentThreadShell;
  readonly spec: CaptainSpec;
  readonly lead: EnvironmentThreadShell | null;
  readonly leadKeys: ReadonlySet<string>;
}): boolean => {
  const { thread, spec, lead } = input;
  if (thread.environmentId !== spec.environmentId) return false;
  if (lead !== null && spawnedBy(thread, lead)) return true;
  if (spawnedByAnotherLead(input)) return false;
  return spec.project !== null && thread.projectId === spec.project.id;
};

const isWorkerOf = (input: {
  readonly thread: EnvironmentThreadShell;
  readonly spec: CaptainSpec;
  readonly lead: EnvironmentThreadShell | null;
  readonly leadKeys: ReadonlySet<string>;
}): boolean => {
  if (!isListed(input.thread)) return false;
  if (input.leadKeys.has(threadKey(input.thread))) return false;
  return belongsTo(input);
};

type Nesting = {
  readonly superSpec: CaptainSpec;
  readonly nested: ReadonlyArray<CaptainSpec>;
  readonly promotedKeys: ReadonlySet<string>;
};

const resolveNestings = (projectSpecs: ReadonlyArray<CaptainSpec>): ReadonlyArray<Nesting> => {
  const resolveAll = (entries: ReadonlyArray<string>, environmentId: EnvironmentId) =>
    entries.map((entry) => resolveEntry({ entry, environmentId, projectSpecs }));
  return projectSpecs
    .filter((spec) => spec.level === "super")
    .map((superSpec) => ({
      superSpec,
      nested: resolveAll(superSpec.nests, superSpec.environmentId),
      promotedKeys: new Set(resolveAll(superSpec.promoted, superSpec.environmentId).map(specKey)),
    }));
};

const nestsSpec = (nesting: Nesting, spec: CaptainSpec): boolean =>
  nesting.nested.some((each) => specKey(each) === specKey(spec));

const tucksAway = (nesting: Nesting, spec: CaptainSpec): boolean =>
  nestsSpec(nesting, spec) && !nesting.promotedKeys.has(specKey(spec));

const isTuckedAway = (spec: CaptainSpec, nestings: ReadonlyArray<Nesting>): boolean =>
  nestings.some((nesting) => tucksAway(nesting, spec));

const stillNestedUnder = (
  spec: CaptainSpec,
  nestings: ReadonlyArray<Nesting>,
): ReadonlyArray<CaptainSpec> => {
  const nesting = nestings.find(({ superSpec }) => specKey(superSpec) === specKey(spec));
  if (nesting === undefined) return [];
  return nesting.nested.filter((nested) => !nesting.promotedKeys.has(specKey(nested)));
};

export type EnvironmentBoundaries = (environmentId: EnvironmentId) => Boundary | null;

const boundaryOf = (input: {
  readonly spec: CaptainSpec;
  readonly nestings: ReadonlyArray<Nesting>;
  readonly environmentBoundaries: EnvironmentBoundaries;
}): Boundary =>
  input.spec.boundary ??
  input.nestings.find((nesting) => nestsSpec(nesting, input.spec))?.superSpec.boundary ??
  input.environmentBoundaries(input.spec.environmentId) ??
  "home";

const isTopLevelThread = (thread: EnvironmentThreadShell): boolean =>
  isListed(thread) && thread.lineage.parentThreadId === null;

const leadsByProjectName = (
  project: EnvironmentProject,
  threads: ReadonlyArray<EnvironmentThreadShell>,
): boolean =>
  threads.some(
    (thread) =>
      thread.environmentId === project.environmentId &&
      isTopLevelThread(thread) &&
      thread.title.trim() === project.title.trim(),
  );

const conventionSpecs = (input: {
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly configuredSpecs: ReadonlyArray<CaptainSpec>;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
}): ReadonlyArray<CaptainSpec> => {
  const configuredProjectIds = new Set(
    input.configuredSpecs.flatMap((spec) => (spec.project === null ? [] : [spec.project.id])),
  );
  const projectLeads = input.projects
    .filter((project) => !configuredProjectIds.has(project.id))
    .filter((project) => leadsByProjectName(project, input.threads))
    .map((project) => ({ ...specOfName(project.title.trim(), project.environmentId), project }));
  const named = new Set([...input.configuredSpecs, ...projectLeads].map(specKey));
  const pinnedLeads = input.threads
    .filter((thread) => thread.pinnedAt !== null && isTopLevelThread(thread))
    .map((thread) => specOfName(thread.title.trim(), thread.environmentId))
    .filter((spec) => !named.has(specKey(spec)));
  return [...projectLeads, ...pinnedLeads];
};

const everySpec = (
  projectSpecs: ReadonlyArray<CaptainSpec>,
  nestings: ReadonlyArray<Nesting>,
): ReadonlyArray<CaptainSpec> => [
  ...new Map(
    [...projectSpecs, ...nestings.flatMap(({ nested }) => nested)].map((spec) => [
      specKey(spec),
      spec,
    ]),
  ).values(),
];

const leadKeysOf = (
  specs: ReadonlyArray<CaptainSpec>,
  threads: ReadonlyArray<EnvironmentThreadShell>,
): ReadonlySet<string> =>
  new Set(
    specs.flatMap((spec) => {
      const lead = findLead(spec, threads);
      return lead === null ? [] : [threadKey(lead)];
    }),
  );

const promotedByName = (nestings: ReadonlyArray<Nesting>): ReadonlyArray<CaptainSpec> =>
  nestings.flatMap(({ nested, promotedKeys }) =>
    nested.filter((spec) => spec.project === null && promotedKeys.has(specKey(spec))),
  );

const topLevelSpecs = (
  projectSpecs: ReadonlyArray<CaptainSpec>,
  nestings: ReadonlyArray<Nesting>,
): ReadonlyArray<CaptainSpec> => [
  ...projectSpecs.filter((spec) => !isTuckedAway(spec, nestings)),
  ...promotedByName(nestings),
];

const placedThreadKeys = (captains: ReadonlyArray<Captain>): ReadonlySet<string> =>
  new Set(
    captains.flatMap((captain) => [
      ...(captain.lead === null ? [] : [threadKey(captain.lead)]),
      ...captain.workers.map(threadKey),
    ]),
  );

const sectionsOf = (input: {
  readonly captains: ReadonlyArray<Captain>;
  readonly localBoundary: Boundary;
}): ReadonlyArray<CrewSection> =>
  boundaryOrderFrom(input.localBoundary)
    .map((boundary) => ({
      boundary,
      captains: input.captains.filter((captain) => captain.boundary === boundary),
    }))
    .filter((section) => section.captains.length > 0);

export const buildCrew = (input: {
  readonly configured: ReadonlyArray<ConfiguredProject>;
  readonly projects?: ReadonlyArray<EnvironmentProject>;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly environmentBoundaries?: EnvironmentBoundaries;
  readonly localBoundary?: Boundary;
}): Crew => {
  const threads = input.threads.filter(isLive).toSorted(newestFirst);
  const environmentBoundaries = input.environmentBoundaries ?? (() => null);
  const configuredSpecs = input.configured.map(specOfProject);
  const projectSpecs = [
    ...configuredSpecs,
    ...conventionSpecs({ projects: input.projects ?? [], configuredSpecs, threads }),
  ];
  const nestings = resolveNestings(projectSpecs);
  const specs = everySpec(projectSpecs, nestings);
  const leadKeys = leadKeysOf(specs, threads);
  const toCaptain = (spec: CaptainSpec): Captain => {
    const lead = findLead(spec, threads);
    return {
      key: specKey(spec),
      name: spec.name,
      avatar: spec.avatar,
      level: spec.level,
      boundary: boundaryOf({ spec, nestings, environmentBoundaries }),
      lead,
      workers: threads.filter((thread) => isWorkerOf({ thread, spec, lead, leadKeys })),
      nested: stillNestedUnder(spec, nestings).map(toCaptain),
    };
  };
  const placed = placedThreadKeys(specs.map(toCaptain));
  return {
    sections: sectionsOf({
      captains: topLevelSpecs(projectSpecs, nestings).map(toCaptain),
      localBoundary: input.localBoundary ?? "home",
    }),
    unplaced: threads.filter((thread) => isListed(thread) && !placed.has(threadKey(thread))),
  };
};

const everyCaptain = (crew: Crew): ReadonlyArray<Captain> => {
  const flatten = (captain: Captain): ReadonlyArray<Captain> => [
    captain,
    ...captain.nested.flatMap(flatten),
  ];
  return crew.sections.flatMap((section) => section.captains.flatMap(flatten));
};

type ThreadRef = Pick<EnvironmentThreadShell, "environmentId" | "id">;

export const leadsThread = (captain: Captain, thread: ThreadRef): boolean =>
  captain.lead !== null && threadKey(captain.lead) === threadKey(thread);

const employsThread = (captain: Captain, thread: ThreadRef): boolean =>
  captain.workers.some((worker) => threadKey(worker) === threadKey(thread));

const crewsThread = (captain: Captain, thread: ThreadRef): boolean =>
  leadsThread(captain, thread) || employsThread(captain, thread);

export const captainOfThread = (crew: Crew, thread: ThreadRef): Captain | null =>
  everyCaptain(crew).find((captain) => crewsThread(captain, thread)) ?? null;
