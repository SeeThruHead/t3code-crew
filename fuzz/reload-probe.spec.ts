import { always, eventually, now } from "@antithesishq/bombadil";
import { actions, extract, weighted } from "@antithesishq/bombadil/browser";

const crewShown = extract(
  (state) => state.document.querySelector('nav[aria-label="Crew"]') !== null,
);

const opsSection = extract((state) => {
  const row = Array.from(
    state.document.querySelectorAll('nav[aria-label="Crew"] [data-sidebar="menu-button"]'),
  ).find((button) => (button.textContent ?? "").endsWith("ops"));
  return row?.closest("nav > section[aria-label]")?.getAttribute("aria-label") ?? null;
});

const lastWasReload = extract((state) => state.lastAction === "Reload");

export const opsIsPlaced = always(() => opsSection.current !== "nowhere");

export const crewReturnsAfterReload = always(
  now(() => lastWasReload.current).implies(
    eventually(() => crewShown.current).within(20, "seconds"),
  ),
);

export const probeActions = weighted([
  [10, actions(() => ["Wait"])],
  [1, actions(() => ["Reload"])],
]);
