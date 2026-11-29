---
name: package-release
description: "Use this skill when preparing Laravel package releases: CHANGELOG.md updates, generated release notes, GitHub release workflows, version checks, tags, release validation, or release automation changes. Never publish autonomously."
license: MIT
metadata:
  author: laravel
---

# Package Release

## Primary Goal

Prepare a safe, manually controlled package release checklist without tagging, pushing, or publishing unless the user explicitly approves that action.

## Workflow

1. **Validate the package before release:**
   - Run PHP checks: `composer test` (runs PHPStan, Pint, Rector dry-run, type coverage, and Pest unit tests).
   - Run frontend and registry checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run registry:validate`, and `npm run registry:build` (verify `public/r/` is up to date with `registry.json` and registry sources).
   - Confirm CI is green on `main` (`.github/workflows/tests.yml`, `.github/workflows/integration.yml`, `.github/workflows/registry.yml`).
2. **Determine the next version:**
   - `composer.json` declares no explicit `version` field; Packagist infers versions from Git tags on `main`.
   - Choose the next Semantic Versioning tag (`vMAJOR.MINOR.PATCH`) from the changes since the previous tag:
     - `PATCH` for backward-compatible bug fixes (`fix:`).
     - `MINOR` for backward-compatible features (`feat:`).
     - `MAJOR` for breaking changes (`!` or `BREAKING CHANGE:`).
3. **Prepare release notes:**
   - Review `CHANGELOG.md` (including `## [Unreleased]`), merged PRs, and `.github/release.yml` categories (`breaking`, `enhancement`, `bug`, `documentation`, `dependencies`, `maintenance`).
   - Draft concise, user-facing release notes (or use GitHub's "Generate release notes" button and refine the output).
4. **Create the GitHub Release manually (maintainer action):**
   - Do not tag, push, or publish a release without explicit user authorization.
   - The maintainer creates and publishes a GitHub Release on `main` with the target tag (for example `v0.3.0`), release name, and release notes.
5. **Automated changelog update (`.github/workflows/update-changelog.yml`):**
   - Publishing the release (`release: types: [released]`) triggers `.github/workflows/update-changelog.yml`.
   - The workflow checks out `main`, runs `stefanzweifel/changelog-updater-action@v1` using the published release name (`latest-version`) and release body (`release-notes`), and commits only `CHANGELOG.md` back to `main` with commit message `Update CHANGELOG`.
6. **Verify the release and changelog update:**
   - Confirm the `Update Changelog` GitHub Actions run succeeded and committed `CHANGELOG.md` to `main`.
   - Confirm `.github/workflows/release-verification.yml` succeeded (verifies the published tag, Packagist indexing, and `raw.githubusercontent.com/.../<tag>/public/r/` shadcn registry artifacts).

## References

- `CHANGELOG.md`
- `.github/release.yml`
- `.github/workflows/update-changelog.yml`
- `.github/workflows/release-verification.yml`
- `.github/workflows/tests.yml`
- `composer.json`

## Examples

- Prepare a release by running `composer test` and registry checks, determining the next SemVer tag from commits since the last tag, drafting release notes from `CHANGELOG.md` and `.github/release.yml`, and handing off to the maintainer to publish the GitHub Release.
- Update release notes grouping in `.github/release.yml` when a new PR label convention is added.

## Anti-Patterns

- Creating tags, pushing branches, or publishing releases without explicit approval.
- Skipping `composer test` or registry validation before recommending a release.
- Introducing automated version bumping, release PR bots, or CI-coupled publishing.
- Editing `CHANGELOG.md` version headings manually to duplicate what `update-changelog.yml` will insert on release.
- Changing release workflows without checking `.github/workflows/tests.yml` and `.github/workflows/release-verification.yml`.
