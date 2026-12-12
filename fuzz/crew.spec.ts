import { always, eventually, next, now } from "@antithesishq/bombadil";
import { actions, extract, getFingerprint, weighted } from "@antithesishq/bombadil/browser";
import { back, forward, reload, waitOnce } from "@antithesishq/bombadil/browser/defaults/actions";

export {
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
} from "@antithesishq/bombadil/browser/defaults/properties";

type Rect = { left: number; top: number; right: number; bottom: number };

type Disclosure = { key: string; expanded: boolean; rect: Rect };

type Row = {
  name: string;
  kind: "captain" | "worker";
  section: string | null;
  active: boolean;
  disabled: boolean;
  rect: Rect;
};

type CaptainItem = {
  name: string;
  section: string | null;
  depth: number;
  showsWorkers: boolean;
  holdsRoute: boolean;
  workers: string[];
};

type CrewView = {
  present: boolean;
  path: string;
  sections: string[];
  disclosures: Disclosure[];
  rows: Row[];
  captains: CaptainItem[];
  otherThreads: string[];
};

const EMPTY: CrewView = {
  present: false,
  path: "",
  sections: [],
  disclosures: [],
  rows: [],
  captains: [],
  otherThreads: [],
};

const view = extract((state): CrewView => {
  const document = state.document;
  const path = state.window.location.pathname + state.window.location.hash;
  const nav = document.querySelector('nav[aria-label="Crew"]');
  if (nav === null) return { ...EMPTY, path };

  const rectOf = (element: Element): Rect => {
    const box = element.getBoundingClientRect();
    return { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
  };
  const sectionOf = (element: Element): string | null => {
    const section = element.closest("nav > section[aria-label]");
    return section === null ? null : section.getAttribute("aria-label");
  };
  const nameOf = (button: Element): string => {
    const spans = Array.from(button.querySelectorAll("span")).filter(
      (span) =>
        span.getAttribute("aria-hidden") === null &&
        span.getAttribute("role") !== "img" &&
        span.children.length === 0,
    );
    return (spans[0]?.textContent ?? "").trim();
  };
  const disclosureKey = (button: Element): string => {
    const label = button.getAttribute("aria-label");
    if (label !== null) return label.replace(/^(Expand|Collapse) /, "");
    return (button.textContent ?? "").replace(/\d+\s*$/, "").trim();
  };

  const disclosures = Array.from(nav.querySelectorAll("button[aria-expanded]")).map(
    (button): Disclosure => ({
      key: disclosureKey(button),
      expanded: button.getAttribute("aria-expanded") === "true",
      rect: rectOf(button),
    }),
  );

  const rowButtons = Array.from(
    nav.querySelectorAll('[data-sidebar="menu-button"], [data-sidebar="menu-sub-button"]'),
  );
  const rows = rowButtons.map((button): Row => ({
    name: nameOf(button),
    kind: button.getAttribute("data-sidebar") === "menu-button" ? "captain" : "worker",
    section: sectionOf(button),
    active: button.getAttribute("data-active") === "true",
    disabled: button.getAttribute("aria-disabled") === "true",
    rect: rectOf(button),
  }));

  const captainItems = Array.from(nav.querySelectorAll('[data-sidebar="menu-button"]')).map(
    (button): CaptainItem => {
      const item = button.parentElement;
      const sub = item?.querySelector(':scope > [data-sidebar="menu-sub"]');
      const workerButtons =
        sub === null || sub === undefined
          ? []
          : Array.from(sub.querySelectorAll('[data-sidebar="menu-sub-button"]'));
      const nestedDepth = (() => {
        const ancestors = (element: Element | null, count: number): number =>
          element === null
            ? count
            : ancestors(
                element.parentElement?.closest('[data-sidebar="menu-item"]') ?? null,
                count + 1,
              );
        return ancestors(item?.parentElement?.closest('[data-sidebar="menu-item"]') ?? null, 0);
      })();
      return {
        name: nameOf(button),
        section: sectionOf(button),
        depth: nestedDepth,
        showsWorkers: workerButtons.length > 0,
        workers: workerButtons.map(nameOf),
        holdsRoute:
          button.getAttribute("data-active") === "true" ||
          workerButtons.some((worker) => worker.getAttribute("data-active") === "true") ||
          (item?.querySelector('[data-active="true"]') ?? null) !== null,
      };
    },
  );

  const other = nav.querySelector('section[aria-label="Other threads"]');
  const otherThreads =
    other === null
      ? []
      : Array.from(other.querySelectorAll('[data-sidebar="menu-sub-button"]')).map(nameOf);

  return {
    present: true,
    path,
    sections: Array.from(nav.querySelectorAll(":scope > section[aria-label]"))
      .map((section) => section.getAttribute("aria-label") ?? "")
      .filter((label) => label !== "Other threads"),
    disclosures,
    rows: rows.filter((row) => row.section !== "Other threads" || row.kind === "worker"),
    captains: captainItems,
    otherThreads,
  };
});

const lastClick = extract((state) => {
  const action = state.lastAction;
  if (action === null || typeof action !== "object" || !("Click" in action)) return null;
  return action.Click.point;
});

const contains = (rect: Rect, point: { x: number; y: number }): boolean =>
  point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom;

const isThreadRoute = (path: string): boolean => /^\/[^/]+\/[^/]+/.test(path.replace(/^\/#/, "/"));

export const disclosureFlipsOnClick = always(
  now(() => {
    const before = view.current;
    return next(() => {
      const click = lastClick.current;
      if (click === null) return true;
      const clicked = before.disclosures.find((each) => contains(each.rect, click));
      if (clicked === undefined) return true;
      const after = view.current.disclosures.find((each) => each.key === clicked.key);
      return after !== undefined && after.expanded === !clicked.expanded;
    });
  }),
);

export const threadRowClickOpensThatThread = always(
  now(() => {
    const before = view.current;
    return next(() => {
      const click = lastClick.current;
      if (click === null) return true;
      const clicked = before.rows.find(
        (row) =>
          contains(row.rect, click) && !before.disclosures.some((d) => contains(d.rect, click)),
      );
      if (clicked === undefined || clicked.disabled) return true;
      const after = view.current;
      if (!isThreadRoute(after.path)) return false;
      return after.rows.some((row) => row.name === clicked.name && row.active);
    });
  }),
);

export const neverAPartialLayout = always(() => {
  const current = view.current;
  if (!current.present) return true;
  if (current.sections.length === 0) return true;
  return current.sections.includes("Home") && current.sections.includes("Work");
});

export const localSectionComesFirst = always(() => {
  const current = view.current;
  if (!current.present || current.sections.length === 0) return true;
  return current.sections[0] === "Home";
});

export const captainInOneSectionOnly = always(() => {
  const names = view.current.captains.map((captain) => captain.name);
  return new Set(names).size === names.length;
});

export const workersOnlyShowUnderTheCaptainYouAreIn = always(() =>
  view.current.captains.every((captain) => !captain.showsWorkers || captain.holdsRoute),
);

const FIXTURE_WORKERS: Record<string, string[]> = {
  alpha: ["alpha task one", "alpha task two"],
  "beta-lead": ["beta job"],
  ops: ["ops worker"],
  chief: [],
  gamma: [],
  delta: [],
};

export const workersSitUnderTheirCaptain = always(() =>
  view.current.captains.every((captain) => {
    const expected = FIXTURE_WORKERS[captain.name];
    if (expected === undefined) return true;
    return captain.workers.every((worker) => expected.includes(worker));
  }),
);

export const sidebarSettlesAfterLoad = always(
  now(() => view.current.present).implies(
    eventually(() => {
      const current = view.current;
      if (!current.present) return true;
      return current.sections.includes("Home") && current.sections.includes("Work");
    }).within(2, "seconds"),
  ),
);

export const atMostOneActiveRow = always(
  () => view.current.rows.filter((row) => row.active).length <= 1,
);

const crewTargets = extract((state) => {
  const nav = state.document.querySelector('nav[aria-label="Crew"]');
  if (nav === null) return [];
  return Array.from(nav.querySelectorAll("button"))
    .filter((button) => button.getAttribute("aria-disabled") !== "true")
    .flatMap((button) => {
      const box = button.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) return [];
      const point = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      if (point.y < 0 || point.y > state.window.innerHeight) return [];
      const hit = state.document.elementFromPoint(point.x, point.y);
      if (hit === null || !(hit === button || button.contains(hit))) return [];
      return [{ fingerprint: getFingerprint(button), point }];
    });
});

const crewClicks = actions(() => crewTargets.current.map((target) => ({ Click: target })));

const settle = actions(() => ["Wait"]);

export const crewActions = weighted([
  [20, crewClicks],
  [2, back],
  [1, forward],
  [1, reload],
  [2, waitOnce],
  [1, settle],
]);
