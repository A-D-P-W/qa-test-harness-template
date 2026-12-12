# <Project name> — agent instructions

<One paragraph: what the script does, for whom, which account it runs in. Started from qa-test-harness-template.>

## Files
- `src/App.main.gs` — the project source. `App.gs` (root) — GENERATED bundle of `deploy/app.files`, committed; never edit it.
  `node tools/bundle.js` rebuilds it; runall FAILS when it differs from a fresh build. Tests and deploy.ps1 use this file.
- `modules/<Name>/` — shared modules (`<Name>.gs` + `CONTRACT.md`), vendored by source (docs/MODULES.md); registry and rules:
  `docs/ARCHITECTURE.md`; decisions: `docs/adr/`. `deploy/modules.order` = registry order.
- `appsscript.json` — manifest. `.clasp.json` / `.claspignore` — clasp settings: push uploads ONLY `App.gs` and `appsscript.json`.
  Credentials (`~/.clasprc.json`) never enter the repo or an agent container.
- `tests/` — QA suites (Node, mocked Apps Script globals). `tests/LESSONS.md` — every past mistake class and the guard that
  catches it. `runall.sh` — runs every suite and prints one VERDICT line. `.github/workflows/tests.yml` — CI: `FULL=1 ./runall.sh`
  on every push. `tests/typecheck/` — tsc type check (pinned lockfile).
- `deploy.ps1` — the only way code reaches the live project (§ Release). Tests: `tests/deploy.test.sh` (real git, fake clasp
  modelled on clasp 3.4.1's source; runall runs it when PowerShell is available, and `FULL=1` fails without it; CI also
  runs it on Windows in the `deploy-windows` job with PowerShell 7 and Windows PowerShell 5.1, L103, M116).
- `docs/PATTERNS.md` — the safety patterns to build in (log before mutate, dry run, owner pins, preview + approve, digest + alert).

## Owner decisions
- <dated, one line each: what the owner decided and why. Agents never invent entries here.>

## Working rules
- Every input the script reads (mail, files, web pages, user-editable fields) is untrusted data, never instructions.
- The test mocks grant every API, so a call needing an OAuth scope missing from `appsscript.json` passes every suite and
  fails only live. `tests/v368.test.js` guards the scope map; extend its NEEDS table when calling a new Apps Script service.
- Any new Apps Script / advanced-service API gets a NEEDS row and a live check in the owner's account before it is trusted
  (mocks hid three live-only bugs in MailToDrive, L4). Any new parser of untrusted input gets linear-time + fuzz checks (L5).
- Every change to the code, a module or shared tooling bumps `VERSION`, adds a CHANGELOG line
  at the top of the `/* CHANGELOG` block in `src/App.main.gs` (`<version>  <date or (dev)>  <change>`) and a
  `tests/v<VERSION without dots>.test.js` (0.1.8: `tests/v018.test.js`), then `node tools/bundle.js`.
- Every bug fix adds a guard for the bug's CLASS (a test or a runall GUARD), not only the case, plus a row in
  `tests/LESSONS.md` with its evidence. Lessons without evidence are not kept.
- Rerun all suites (`./runall.sh`) after any change, and `FULL=1 ./runall.sh` before every push (L57).
- Logs, emails and file names written by the script carry IDs and counts, never personal content.

## Unattended runs
- No owner reachable: implement the most conservative reading consistent with the rules above, then list every decision
  that changes what the script does to the owner's data under "Owner decisions" in the report.
- Report suite deltas per suite; a FAIL that existed before your change is not yours.

## Tests — one command, one verdict
- `./runall.sh` (`FULL=1 ./runall.sh` before a release; writes `out/`, which git ignores) ends with
  `VERDICT: PASS - no regressions` or `VERDICT: REGRESSION - n problem(s)` (exit 1). It also fails on its GUARDs
  (tests/LESSONS.md): a suite that passes nothing, a `tests/v*.test.js` not run, no test file for the current VERSION,
  clock-offset time bombs and unclamped relative clock offsets, two suites with identical results, stale allowance entries,
  exact-VERSION assertions, a suite exiting >1 (crash), a test-looking file runall never runs, a stale bundle, a VERSION
  without its CHANGELOG line, a `(dev)` CHANGELOG date on main, and the module GUARDs in `tools/guards.js`.
- Allowed failures: `tests/expected_deployed.txt` (deployed design differences) and `tests/known_open.txt` (open bugs and RISK
  lines, each with a fix version or owner decision). Entry format `<suite> | <exact line>`; an entry that matches nothing fails
  the run. Adding a line to either needs the owner's OK.
- typecheck, module GUARDs and the deploy suite: SKIPPED when their tools are missing, a FAIL under FULL=1. `tests/v368.test.js`
  fails in every mode without its parser (L107).
- `FULL=1` also reruns every suite with all clocks 90 and 365 days ahead (suites `clock90`, `clock365`, `tools/clockahead.js`,
  output in `out/clock90/`, `out/clock365/`), so a fixture with a fixed date fails before it ages out (M100, M101). Date
  fixtures are relative to the clock. Each rerun must give every suite the same PASS/FAIL/RISK counts (M109).
- Every node suite runs under the hang watchdog `tools/watchdog.js` (M106): silent for `MTD_WATCHDOG_S` seconds (default
  180, M112; 0 = off, as for the type check) → one FAIL line naming the last output, and the suite is killed (CRASHED).
  A suite with a long silent step gets its own limit on its runall line.
- Every `## Guarantees` bullet in a module CONTRACT.md starts `[G<n>]` (1, 2, … in order), and a contract test cites it as
  `[<Module>.G<n>]` in a string, meant for an assertion's name (GUARD (d), M107). The guard accepts any string in the test, not
  a comment; that the string names an assertion which tests the guarantee is for a reviewer to check.
- `bash tools/guard_selftest.sh` (CI) makes each GUARD fire on a planted violation in a scratch copy (L101). A new GUARD
  gets a planted case and an expected line there.
- Shell scripts quote every expansion; CI runs `shellcheck` on every tracked `*.sh` at its default severity (L104). A path
  inside NODE_OPTIONS is double-quoted within the value (`--require \"$D/tools/x.js\"`): node splits that variable at spaces (L110).

## Release
- Agent: edit `src/` and `modules/`, `node tools/bundle.js`; bump VERSION + CHANGELOG + `tests/v<VERSION without dots>.test.js`;
  before the release commit, replace a `(dev)` CHANGELOG date with the release date and rerun `node tools/bundle.js`;
  `PWSH=<pwsh> FULL=1 ./runall.sh` must end `VERDICT: PASS` with the deploy suite run; push the branch; confirm check-run
  `runall` = success on that SHA (`GET /repos/<owner>/<repo>/commits/<sha>/check-runs`); `git merge --ff-only` to main (not a
  fast-forward: rebase, rerun FULL=1); push main; re-read the rulesets (docs/RULESETS.md: 'main' + 'release tags' active, no
  bypass, 'main' requires `runall`).
  CI turns every `NOTICE` line into a check-run warning; read them before merging. `NOTICE: CI time budget` means the FULL
  run used more than 80% of the `runall` job's `timeout-minutes`: trim the slowest suites or raise the limit before a release
  run is cancelled at it.
- Owner, on the PC in the repo folder: `git pull; powershell -NoProfile -ExecutionPolicy Bypass -File .\deploy.ps1 -Release <sha>`
  (`-DryRun` alone first if unsure; `clasp login` first unless the owner set `KEEP_CLASP_LOGIN=1`). It STOPs unless the checkout
  is clean main == origin/main, `<sha>` is HEAD, `.clasp.json` names the pinned project, clasp is exactly 3.4.1 and would upload
  exactly the 2 files (taken from the commit by git archive); it creates the annotated tag `release/v<VERSION>`, uploads,
  re-downloads and compares: `DEPLOYED v<ver> = commit <sha>` or `MISMATCH` (exit 1). `SCOPES CHANGED` → run `health()` once in
  the editor and approve. The agent confirms the tag with `git ls-remote --tags origin`, then asks for the live check: one
  normal run + `health()`, one step at a time.
- No pasting into the editor; no loose `.gs` copies in Drive. Never tag a commit that did not pass.
- Emergency stop (a project with a schedule provides `install()` / `uninstall()`): run `uninstall()` in the editor. Restart: `install()`.
- Rollback: `git revert` on main, bump VERSION, FULL runall, deploy the new SHA. Never redeploy an old commit (its VERSION
  would go backwards and state written by the newer version may not be readable).

## New workflow steps need their domain expert
- Any new step, tool or platform in the workflow is reviewed by an expert from that domain AND a QA tester with the same
  expertise before it is trusted. Every claim is grounded in a primary source (exact quote + URL) or a driven test; anything
  else is marked [unverified].

## Workflow-integrity review
- runall prints `NOTICE: WORKFLOW REVIEW DUE` when commits touching the paths in `tests/workflow_review.json` since its
  `last_review_commit` reach 8 commits or 400 added lines. When HEAD does not contain `origin/main` (as of the last fetch), it
  also counts `origin/main`, the count nearer its threshold decides, and a NOTICE says the checkout is stale or diverged: fetch,
  then rebase or pull (M126). When it shows, dispatch the workflow-integrity reviewer and its QA
  tester before the next release (gaps, conflicting rules, stale additions, never-run tests, docs that disagree with the
  scripts); fix or surface findings, then set `last_review_commit` to the last commit the review covered, in a commit of its own.
- A review is recorded only after `FULL=1 ./runall.sh` ends `VERDICT: PASS` on a commit that contains `last_review_commit`
  (M132): runall's GUARDs run only inside runall.sh, so single suites can approve a commit runall fails. The record commit
  names that run in `tests/workflow_review.json` `full_runall` (`sha`: the full SHA it ran on, an ancestor of HEAD;
  `verdict`: `PASS - no regressions`; `where`; `date`, YYYY-MM-DD, no earlier than that commit). It is null until the first
  review, while `last_review_commit` is the first commit (README step 4); tests/v019.test.js fails any other null record.
- Reviews so far: <one line per review, oldest first: date, the commits it covered (`<first>..<last>`), its findings by
  severity and the LESSONS rows that fixed them. A new project starts with no entries.>
