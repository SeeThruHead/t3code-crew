import { definePlugin } from "~/plugins/api";

import { CrewHeader } from "./CrewHeader";
import { CrewSidebar } from "./CrewSidebar";

export default definePlugin({
  name: "crew",
  SidebarThreadList: CrewSidebar,
  ChatHeaderStart: CrewHeader,
  foldMessage: ({ message }) => (message.createdBy === "agent" ? true : undefined),
});
