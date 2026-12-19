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
