import type { EnvironmentId } from "@t3tools/contracts";

import type { Boundary } from "./TeamConfig";

const BOUNDARY_BY_ENVIRONMENT: Readonly<Record<string, Boundary>> = {
  "c31c9dcf-590b-41f3-b4a3-944a64df2cbc": "work",
  "42b618e1-5b62-43d5-b83a-1a9ad482924e": "home",
  "63d5705f-3b1c-4ab6-b7d6-720bd4a92a9a": "home",
};

export const environmentBoundary = (environmentId: EnvironmentId): Boundary | null =>
  BOUNDARY_BY_ENVIRONMENT[environmentId] ?? null;
