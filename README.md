# Crew

A plugin for T3 Code's sidebar. It shows the agents you talk to as captains, grouped into Home and Work, with each captain's workers nested under it. The section for the machine you are at comes first.

It runs on the fork at SeeThruHead/t3code, branch `sk/plugin-seam`. That branch starts at the v0.1.15 tag and adds a small plugin seam: plugins live in `apps/web/plugins/<name>/` (ignored by the fork's git), and the sidebar, chat header and message folding ask them first.

## Set it up on a machine

These steps are for the agent on that machine.

1. Clone the fork and check out the branch:

   ```sh
   git clone git@github.com:SeeThruHead/t3code.git ~/code/t3code
   cd ~/code/t3code
   git checkout sk/plugin-seam
   git remote add upstream https://github.com/pingdotgg/t3code.git
   git remote set-url --push upstream DISABLED
   ```

2. Put this plugin inside it:

   ```sh
   git clone git@github.com:SeeThruHead/t3code-crew.git apps/web/plugins/crew
   ```

3. Install Vite+ if `vp` is missing (see `docs/operations/00_development.md` in the fork), then install and build:

   ```sh
   vp i
   cd apps/web
   vp build --watch
   ```

   Leave the build running while you work on the plugin; the desktop app reloads when `dist` changes.

4. In the T3 Code desktop app, open View, then Use Custom Frontend, choose the folder `~/code/t3code/apps/web/dist`, and choose Trust and Use. View, then Restore Bundled Frontend switches back.

## Configure captains

Without any config, a project whose top-level thread has the project's name becomes a captain, and so does every pinned top-level thread.

To set a captain's avatar, side, and who it nests, put a `t3.team.json` in the project's folder:

```json
{
  "level": "orchestrator",
  "lead": "top-mac",
  "avatar": "💼",
  "boundary": "work"
}
```

- `level`: `super` (an accordion that nests other captains) or `orchestrator` (shows its workers).
- `lead`: the title of the thread you talk to.
- `boundary`: `home` or `work`. Without it, the captain takes its super's side, then its machine's side from `environmentBoundaries.ts`.
- `nests` (super only): captains to tuck under it, by lead name or by folder (`~/code/storm`).
- `promoted` (super only): nested captains to show at the top level anyway.

Each machine's default side is in `environmentBoundaries.ts`, keyed by T3 environment id.

## Develop

From the fork's root:

```sh
vp run --filter @t3tools/web typecheck
cd apps/web && vp test run --project unit plugins/crew/Crew.test.ts
```

`Crew.ts` is the pure model (who is a captain, whose workers are whose, which section). `crewAtom.ts` feeds it from T3's state. `CrewSidebar.tsx` and `CrewHeader.tsx` render it.
