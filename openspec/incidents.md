# Incidents

Project-level log of what went wrong while specifying and building this project, and what
to check next time. Written by the lcd-spec skill (frustration audits, pre-apply audit
blockers, review loops that hit the cap, bugs found after archive). Read at the start of
every new change.

Keep entries short. The **Lesson** line is what future changes read - write it as an
instruction that a future spec, grill, plan or audit can act on.

## Lessons index

<!-- One line per active lesson, newest first: INC-id - lesson. Retire a lesson by moving
     its line to "Retired lessons" with the reason. -->

- INC-20261225-1 - Run the web test suite on the Node major that CI uses (`node-version` in `.github/workflows/deploy.yml`, e.g. `npx -y node@24 ../node_modules/vitest/vitest.mjs run` from `web/`) before pushing; a green run on the local Node is not CI evidence.
- INC-20261219-1 - Before planning, check `git rev-list --count HEAD..origin/main` and that the base branch has the commits the plan relies on (`git log <parent>..<base>`); uncommitted work is not a base.

## Entries

<!--
### INC-YYYYMMDD-N: <short title>
- **Date:** YYYY-MM-DD
- **Change:** <change name or "none">
- **Stage:** context | brainstorm | artifacts | grill | plan | audit | apply | after-archive
- **Signal:** frustration L<n> | audit blocker | review cap | test failure | user report
- **What happened:** <one or two sentences, facts only>
- **Wrong belief:** <the assumption that turned out false, or "not established">
- **Evidence:** <path:line, command output, commit>
- **Class:** rot | stillborn | misread-request | written-not-consumed | wrong-runtime |
  syntax-roulette | scope-creep | unverified-claim | other
- **Fix:** <what changed, commit or artifact>
- **Lesson:** <imperative sentence a future stage can apply>
-->

### INC-20261219-1: plan built on a stale checkout and on an uncommitted base
- **Date:** 2026-12-19
- **Change:** seo-server-meta
- **Stage:** audit
- **Signal:** audit blocker
- **What happened:** artifacts were first written against a local `main` 156 commits behind `origin/main`; later the plan named `feat/seo-visuals` as its base while that branch had no commits of its own.
- **Wrong belief:** the local checkout is current, and a branch with work in its worktree carries that work.
- **Evidence:** `git rev-list --count HEAD..origin/main` = 156; `git log fix/e2e-windows-fixture-name..feat/seo-visuals` empty.
- **Class:** stillborn
- **Fix:** artifacts re-checked against `origin/main`; plan Task 0.0 commits the visuals before branching.
- **Lesson:** Before planning, check `git rev-list --count HEAD..origin/main` and that the base branch has the commits the plan relies on (`git log <parent>..<base>`); uncommitted work is not a base.

## Retired lessons

### INC-20261225-1: web tests green locally on Node 22, red in CI on Node 24
- **Date:** 2026-12-25
- **Change:** seo-server-meta
- **Stage:** apply
- **Signal:** test failure
- **What happened:** after the push of tasks 2.2–3.2 to `main`, CI `npm test -w web` failed on three new real-router tests (`seoHandover.test.ts` ×2, `PageHead.test.tsx` map → musician), so the deploy did not run; every local run, task reviews and the final review had them green.
- **Wrong belief:** the local Node (v22.21.1) behaves like CI's (`node-version: 24`); Node 24's undici rejects jsdom's `AbortSignal` in `new Request(…, { signal })` that React Router builds on `router.navigate`.
- **Evidence:** CI run 51820359176 (`TypeError: RequestInit: Expected signal ("AbortSignal {}") to be an instance of AbortSignal.`); reproduced with `npx -y node@24 ../node_modules/vitest/vitest.mjs run src/app/seoHandover.test.ts src/ui/layout/PageHead.test.tsx` → 3 failed.
- **Class:** wrong-runtime
- **Fix:** test-infrastructure fix on `feat/seo-server-meta` (see the commit after `1cba597`).
- **Lesson:** Run the web test suite on the Node major that CI uses before pushing; a green run on the local Node is not CI evidence.
