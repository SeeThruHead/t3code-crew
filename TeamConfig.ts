import { fromLenientJson } from "@t3tools/shared/schemaJson";
import { Exit, Schema } from "effect";

export const TEAM_CONFIG_FILE_NAME = "t3.team.json";

export const Boundary = Schema.Literals(["home", "work"]);
export type Boundary = typeof Boundary.Type;

export const TeamConfig = Schema.Struct({
  level: Schema.Literals(["super", "orchestrator"]),
  lead: Schema.String,
  avatar: Schema.optional(Schema.String),
  boundary: Schema.optional(Boundary),
  nests: Schema.optional(Schema.Array(Schema.String)),
  promoted: Schema.optional(Schema.Array(Schema.String)),
});
export type TeamConfig = typeof TeamConfig.Type;

const decodeTeamConfig = Schema.decodeExit(fromLenientJson(TeamConfig));

export const parseTeamConfig = (contents: string): TeamConfig | null => {
  const decoded = decodeTeamConfig(contents);
  return Exit.isSuccess(decoded) ? decoded.value : null;
};
