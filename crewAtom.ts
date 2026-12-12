import type { EnvironmentId, ProjectReadFileResult } from "@t3tools/contracts";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { AsyncResult, Atom } from "effect/reactivity";

import { localEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { environmentProjects, projectEnvironment } from "~/state/projects";
import { environmentThreadShells } from "~/state/threads";

import { buildCrew, type ConfiguredProject } from "./Crew";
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

const localBoundaryOf = (environmentId: EnvironmentId | null) =>
  environmentId === null ? "home" : (environmentBoundary(environmentId) ?? "home");

export const crewAtom = Atom.make((get) => {
  const projects = get(environmentProjects.projectsAtom).filter((project) => !project.isScratch);
  return buildCrew({
    configured: projects.flatMap((project) =>
      configuredProject(project, get(teamConfigFileAtom(project))),
    ),
    projects,
    threads: get(environmentThreadShells.quietThreadShellsAtom),
    environmentBoundaries: environmentBoundary,
    localBoundary: localBoundaryOf(get(localEnvironmentIdAtom)),
  });
});
