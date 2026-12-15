# Contribution Guide

Thank you for considering contributing to Inertia Datatables! Please review the following guidelines before submitting a pull request.

For significant changes, please open an issue first so we can discuss the approach.

## Process

1. Fork the project
2. Create a new branch
3. Code, test, commit, and push
4. Open a pull request detailing your changes

## Guidelines

- Ensure the coding style passes by running `composer lint:check`.
- Send a coherent commit history, making sure each commit in your pull request is meaningful.
- You may need to [rebase](https://git-scm.com/book/en/v2/Git-Branching-Rebasing) to avoid merge conflicts.
- Please remember that we follow [SemVer](http://semver.org/).

## Setup

Clone your fork, then install the dev dependencies:

```bash
composer install
npm ci
```

## Frontend architecture

- Framework-neutral response contracts are owned by `packages/core/src/`.
- The React adapter, components, hooks, and frontend tests are owned by `packages/react/src/`.
- React imports core contracts through the root TypeScript alias `@/components/data-table/contracts`, not the private npm workspace package. The registry installs the contract source alongside React files, so the generated item stays self-contained without a private-package dependency. React's separation from core is therefore enforced by source ownership and the TypeScript alias, not an npm workspace dependency; the core package entry point exists, but React does not consume it through the workspace dependency graph.
- The shadcn registry manifest remains at the repository root and builds its `data-table` item from those package sources. Generated files under `public/r/` must not be edited manually.
- Future framework adapters should depend on core contracts only; they must not depend on React or one another. Each adapter must declare and test an explicit npm workspace dependency on core rather than assuming React's registry-specific source alias provides a package-level integration.
- Install and validate frontend workspaces with npm (`npm ci`, followed by the root npm scripts).

## Lint

Lint your code:

```bash
composer lint:check
```

## Tests

Run all tests:

```bash
composer test
```
