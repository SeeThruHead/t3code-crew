import {
  AVAILABLE_CONNECTION_STATE,
  type SupervisorConnectionState,
} from "@t3tools/client-runtime/connection";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId, ProjectReadFileResult } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";

import { environmentCatalog } from "~/connection/catalog";
import { localEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { environmentProjects, projectEnvironment } from "~/state/projects";
import { environmentThreadShells } from "~/state/threads";

import { buildCrew, type ConfiguredProject, type Crew } from "./Crew";
import { environmentBoundary } from "./environmentBoundaries";
import { parseTeamConfig, TEAM_CONFIG_FILE_NAME } from "./TeamConfig";

const teamConfigFileAtom = (project: EnvironmentProject) =>
  projectEnvironment.readFile({
    environmentId: project.environmentId,
    input: { cwd: project.workspaceRoot, relativePath: TEAM_CONFIG_FILE_NAME, allowMissing: true },
  });

const configuredProject = (
  project: EnvironmentProject,
  file: AsyncResult.AsyncResult<ProjectReadFileResult, unknown>,
): ReadonlyArray<ConfiguredProject> => {
  const data = AsyncResult.getOrElse(file, () => null);
  if (data === null) return [];
  if (data.exists === false) return [];
  if (data.truncated) return [];
  const config = parseTeamConfig(data.contents);
  return config === null ? [] : [{ project, config }];
};

const isEarlyRetry = (connection: SupervisorConnectionState) =>
  connection.phase === "backoff" && connection.desired && connection.attempt <= 2;

const willAnswerSoon = (connection: SupervisorConnectionState) => {
  if (connection.phase === "connected") return true;
  if (connection.phase === "connecting") return true;
  if (connection.phase === "available") return true;
  return isEarlyRetry(connection);
};

const localBoundaryOf = (environmentId: EnvironmentId | null) =>
  environmentId === null ? "home" : (environmentBoundary(environmentId) ?? "home");

const noCrew = buildCrew({
  configured: [],
  projects: [],
  threads: [],
  environmentBoundaries: environmentBoundary,
  localBoundary: "home",
});

export const crewAtom = Atom.make((get): Crew => {
  const connectionOf = (environmentId: EnvironmentId) =>
    AsyncResult.getOrElse(
      get(environmentCatalog.stateAtom(environmentId)),
      () => AVAILABLE_CONNECTION_STATE,
    );
  const projects = get(environmentProjects.projectsAtom).filter((project) => !project.isScratch);
  const configFiles = projects.map((project) => ({
    project,
    file: get(teamConfigFileAtom(project)),
    answersSoon: willAnswerSoon(connectionOf(project.environmentId)),
  }));
  const awaitingConfig = configFiles.some(
    ({ file, answersSoon }) => answersSoon && AsyncResult.isInitial(file),
  );
  if (awaitingConfig) return Option.getOrElse(get.self<Crew>(), () => noCrew);
  return buildCrew({
    configured: configFiles.flatMap(({ project, file }) => configuredProject(project, file)),
    projects,
    threads: get(environmentThreadShells.quietThreadShellsAtom),
    environmentBoundaries: environmentBoundary,
    localBoundary: localBoundaryOf(get(localEnvironmentIdAtom)),
  });
});
