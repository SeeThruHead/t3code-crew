# Crew

A plugin for T3 Code's sidebar. It shows the agents you talk to as captains, grouped into Home and Work, with each captain's workers nested under it. The section for the machine you are at comes first.

Home and Work each start with their accounts: how much of this week is used, underlined by a bar, and how long until it resets. Every bar is a week; a shorter limit, such as the 5-hour one, is mentioned under its account in words once 90% of it is used. Logins that share an account (workers, other machines) share a row, which uses their newest reading. The mark on each bar is where even spending would be by now. A row says so when its reading is old or could not be made.

It runs on the fork at SeeThruHead/t3code, branch `sk/plugin-seam-nightly`. That branch starts at the T3 Code nightly tag `v0.1.16-nightly.20261212.6106` and adds a small plugin seam: plugins live in `apps/web/plugins/<name>/` (ignored by the fork's git), and the sidebar, chat header and message folding ask them first. The older `sk/plugin-seam` branch is on v0.1.15, which can't load a custom frontend.

The desktop app must be a T3 Code version that has View, then Use Custom Frontend (0.1.16 nightlies and later), and the branch should start at the tag matching that app's version.

## Set it up on a machine

These steps are for the agent on that machine.

1. Clone the fork and check out the branch (use HTTPS with `gh auth git-credential` where SSH to GitHub is blocked):

   ```sh
   git clone git@github.com:SeeThruHead/t3code.git ~/code/t3code
   cd ~/code/t3code
   git checkout sk/plugin-seam-nightly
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

4. Point the desktop app at the build. Either open View, then Use Custom Frontend, choose `~/code/t3code/apps/web/dist`, and choose Trust and Use; or, with the app quit, set `"customFrontend": { "directory": "<absolute path to apps/web/dist>" }` in `~/.t3/userdata/desktop-settings.json` and start it. View, then Restore Bundled Frontend switches back.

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

Crew reads each `t3.team.json` once per app session, so an edit shows after a reload.

## Develop

From the fork's root:

```sh
vp run check apps/web/plugins/crew
cd apps/web && vp test run --project unit plugins/crew/Crew.test.ts
```

`Crew.ts` is the pure model (who is a captain, whose workers are whose, which section). `crewAtom.ts` feeds it from T3's state, and holds the previous layout until config reads from machines that are connected or connecting have come back. `CrewSidebar.tsx` and `CrewHeader.tsx` render it.

## Fuzz

`fuzz/` runs [Bombadil](https://github.com/antithesishq/bombadil) against the sidebar on a dev server with its own data, using the Replay (dev) provider. `fuzz/crew.spec.ts` holds the properties (every disclosure flips on one click, a clicked thread opens and shows as active, never a partial Home or Work layout, a captain in one section only, workers under their captain).

```sh
vp run migrate-dev-db --base-dir ~/code/t3code/.t3/fuzz --source ~/.t3/userdata/statev2.sqlite
apps/web/plugins/crew/fuzz/seed.sh
vp run dev --home-dir ~/code/t3code/.t3/fuzz
apps/web/plugins/crew/fuzz/run.sh 3m
```

`run.sh` downloads nothing; put the Bombadil binary at `fuzz/bin/bombadil` and its npm types under `fuzz/node_modules` first. Traces land in `fuzz/out/` (read one with `fuzz/bin/bombadil trace <file> --json`). Bombadil's JavaScript instrumentation leaves the app on its splash screen after a reload, so `run.sh` turns it off.
