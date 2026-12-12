import { always } from "@antithesishq/bombadil";
import { actions, extract } from "@antithesishq/bombadil/browser";

const opsSection = extract((state) => {
  const row = Array.from(
    state.document.querySelectorAll('nav[aria-label="Crew"] [data-sidebar="menu-button"]'),
  ).find((button) => (button.textContent ?? "").endsWith("ops"));
  return row?.closest("nav > section[aria-label]")?.getAttribute("aria-label") ?? null;
});

export const opsIsPlaced = always(() => opsSection.current !== "nowhere");

export const onlyWait = actions(() => ["Wait"]);
