# Reviewed local security fork of braces

Based on upstream 3.0.3, https://github.com/micromatch/braces/commit/74b2db2938fad48a2ea54a9c8bf27a37a62c350d. Original MIT license and attribution are preserved in LICENSE. This is a private repository-local patched distribution (3.0.3-rock.1), not an upstream release. npm overrides route all consumers through this source; no install-time network patching or version impersonation.

Parser nesting and all three public AST walkers have a hard depth ceiling of 100. This also bounds cyclic child graphs. Escaping, normal nesting, ranges and glob expansion retain upstream behavior.

Validation: `node --test tests/dependency-security.test.mjs` from the repository root. Original code fails four of eight regression tests; patched code passes all eight. Full build/CI acceptance is tracked separately in docs/evidence/security-gate-completion.json. ROCKSTAR-PATCH.json records original and patched file digests.

Maintenance: Security / SYS15 owns these temporary forks. Recheck the actual exploit when upstream publishes a fix; do not rely only on its advisory version range. Remove the local override only after the same regression tests and full verify pass with the upstream package. Do not modify vendor/mr.

## Status since 2026-12-14

The fork is not installed. The root `package.json` no longer lists `"braces": "file:vendor/braces"`, and the `braces` override is the exact registry version `3.0.3` instead of `$braces`. The root `package-lock.json` resolves `node_modules/braces` to `https://registry.npmjs.org/braces/-/braces-3.0.3.tgz`, and it has no `vendor/braces` entry.

Why: the production host of avoado.si, OpenAI Sites, rejects `file:` dependencies at its dependency check ("private or unsupported dependency (`file:vendor/braces`)"). Saved versions 397, 398 and 399 failed there, and production stayed on version 396. `@rockstar/braces` is not published on the npm registry, and upstream braces has no release after 3.0.3.

Exposure: braces runs only at build time, inside developer tools, on glob patterns written in this repository. The only consumer is `micromatch@4.0.8`, used only by `fast-glob@3.3.3`. fast-glob comes from `shadcn` (also through `@shadcn/registry` and `@ts-morph/common`) and from `vinext@1.0.0-beta.9` through `vite-plugin-commonjs` and `vite-plugin-dynamic-import`. After `npm run build` with registry braces, six distinctive string literals (two each from `braces/lib`, `micromatch/index.js` and `fast-glob/out`) were found in their sources and in none of the 1,509 files under `dist/server` and the 924 files under `dist/client`. The deployed bundles therefore contain no braces, micromatch or fast-glob code.

What is still checked: the regression tests in `tests/dependency-security.test.mjs` still run against this vendored source and pass. Against the installed registry package, two of the three braces tests fail (the nesting ceiling and the AST walker ceiling), so that protection is not active at build time. The test 'micromatch resolves registry braces 3.0.3 that is byte-identical to the reviewed patch base' checks that micromatch resolves `node_modules/braces` version 3.0.3 and that every file listed in ROCKSTAR-PATCH.json has its `upstreamSha256` (files with a null `upstreamSha256` must be absent). The patch therefore still applies to the installed base, and any upstream change makes the test fail.

To switch the fork back on, choose one:

1. Where the host accepts local packages: restore `"braces": "file:vendor/braces"` in `dependencies` and `"braces": "$braces"` in `overrides`, regenerate the lock, and restore the two wiring assertions from before 2026-12-14.
2. Publish this directory to the npm registry under a scope the company owns (for example as `@<scope>/braces@3.0.3-rock.1`), and set the `braces` override to `npm:@<scope>/braces@3.0.3-rock.1`. This needs an npm account and is an external-service action that only the owner can approve.
