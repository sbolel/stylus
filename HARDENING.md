# Stylus hardened fork

The audit covers Stylus v2.4.19 at `openstyles/stylus@b0c6bc57`, including the `9e593a0` CSP regex fix. The fork tracks the implementation in [Epic #1](https://github.com/sbolel/stylus/issues/1). The mirror branch is `master`. All fork policy changes belong on `hardened`.

## Egress policy

Mode A is the active policy. Extension pages and workers use `connect-src 'self' data: blob:`. Author local styles in the editor and transfer them with Manager's JSON import/export. CSS applied to websites is governed by each site's own policy. Browser-managed profile sync is a separate browser setting.

Mode B is a build-time choice for manual HTTPS UserCSS installation. Set `STYLUS_EGRESS_MODE=B` when building and verifying each artifact. In this mode the connection directive adds `https:`. Supply approved public distribution origins as a comma-separated list in `STYLUS_INSTALL_ORIGINS` for the same build. No distribution origins are approved at the audited baseline. Rebuild without the environment override to return to Mode A. Both modes disable cloud providers, gallery hooks and scheduled remote updates.

## Hardening invariants

| ID | Guarantee |
| --- | --- |
| INV-01 | Browser-issued sender identity, frame URL and top-level tab govern RPC. Core content scripts have four rendering methods. Dispatch resolves only own API members. |
| INV-02 | Extension pages and workers receive the selected explicit CSP in each built manifest. The default policy permits local connections only. |
| INV-03 | The extension preserves the host's HTTP and HTML meta CSP, including on upgrades with saved preferences. |
| INV-04 | Gallery hooks, install counters, error-title searches, cloud OAuth brokers and scheduled style checks are disabled. Remote installs require explicit Mode B policy and a validated destination. |
| INV-05 | Rendering an iframe never copies the top-level origin into a page-visible HTML attribute. |
| INV-06 | The built manifests omit identity, a static key and MAIN-world gallery scripts. The MV3 installer uses a dynamic resource URL. |
| INV-07 | Workers load only packaged file/export pairs. Less rendering disables JavaScript and external importer access. |
| INV-08 | CI uses pinned Actions, read-only contents access, a frozen lockfile without install scripts, and a post-build check for every target. Store publication is disabled. |

## Local browser privileges

MV3 retains `declarativeNetRequestWithHostAccess`. Early style delivery uses session rules to carry the local FOUC cache cookie and removes the rules as tabs unload. Background startup also cleans stale rules. The cache transfer reads a blob URL and icon decoding uses packaged resources or local image data, all covered by the extension CSP. Browser style application still requires the all-URL, all-frame content script.

Frame configuration omits the top-level origin. The Firefox 59+ wrapped-document stylesheet fallback in `src/content/style-injector.js` stays enabled. It selects a creation document for compatible injection on CSP-protected pages and can make sheets readable by page code. It carries no top-level URL. Revisit sheet visibility with a supported Firefox runtime before changing that fallback.

## Fork sync protocol

1. On a clean checkout, verify the upstream fetch URL and the fork push URL with `git remote -v`. Fetch with `git fetch upstream`.
2. Inspect divergence with `git rev-list --left-right --count master...upstream/master`. Preview integration with `git merge-tree --write-tree hardened upstream/master` and review reported conflicts.
3. Review the full upstream diff from the common ancestor. Search added or modified network and privilege paths with the command below. Trace new endpoints, shared wrappers, permissions, content scripts, worker bundles and workflow actions against INV-01 through INV-08.
4. After reviewing the new baseline, rebase the clean hardened branch with `git rebase upstream/master`. Resolve policy changes explicitly and run the full test and three-build verification sequence. Update the recorded baseline only when the new revision is accepted. Mirror updates and publication require their own authorization.

~~~bash
base=$(git merge-base hardened upstream/master)
git diff "$base"..upstream/master -- src tools package.json pnpm-lock.yaml .github/workflows
git diff -G 'fetch[[:space:]]*\(|XMLHttpRequest|API\.|manifest|importScripts|webNavigation'   "$base"..upstream/master -- src tools .github/workflows
~~~
