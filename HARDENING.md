# Stylus hardened fork

The audit covers Stylus v2.4.19 at `openstyles/stylus@b0c6bc57`, including the `9e593a0` CSP regex fix. The fork tracks the implementation in [Epic #1](https://github.com/sbolel/stylus/issues/1). The mirror branch is `master`. All fork policy changes belong on `hardened`.

## Egress policy

Mode A is the active policy. Extension pages and workers use `connect-src 'self' data: blob:`. Author local styles in the editor and transfer them with Manager's JSON import/export. CSS applied to websites is governed by each site's own policy. Browser-managed profile sync is a separate browser setting.

Mode B is a build-time choice for manual HTTPS UserCSS installation. Set `STYLUS_EGRESS_MODE=B` and supply one or more approved public HTTPS origins as a comma-separated list in `STYLUS_INSTALL_ORIGINS` when building and verifying each artifact. In this mode `connect-src` adds only those canonicalized origins, and manual `.user.css` downloads enforce a 30-second timeout and 2 MiB size limit. No distribution origins are approved at the audited baseline. Rebuild without the environment override to return to Mode A. Both modes disable cloud providers, gallery hooks and scheduled remote updates.

## Hardening invariants

| ID | Guarantee |
| --- | --- |
| INV-01 | Browser-issued sender identity, frame URL and top-level tab govern RPC. Core content scripts have four rendering methods, `styles.getSectionsByUrl` is bound to the caller's origin, and dispatch resolves only own API members. |
| INV-02 | Extension pages and workers receive the selected explicit CSP in each built manifest. The default policy permits local connections only. |
| INV-03 | The extension preserves the host's HTTP and HTML meta CSP, including on upgrades with saved preferences. |
| INV-04 | Gallery hooks, install counters, error-title searches, cloud OAuth brokers and scheduled style checks are disabled, and legacy cloud sync state/options are scrubbed on startup. Remote installs require explicit Mode B policy and a validated destination. |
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

## Build and verify

Use Node 24 or later and the pnpm version pinned in `package.json`. The following sequence validates each artifact before the next build replaces `dist/`. It leaves Chrome MV3 ready to load unpacked.

~~~sh
export pnpm_config_ignore_scripts=true pnpm_config_verify_deps_before_run=error
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
for target in firefox mv2 chrome-mv3; do
  pnpm "build-$target" && node tools/verify-hardening.js &&
    STYLUS_WORKER_DIST=dist node --test tools/test-worker-hardening.js || exit 1
done
~~~

In a disposable Chrome profile, open `chrome://extensions`, enable Developer mode and load the generated `dist/` directory. Import a benign test style in Manager. Confirm its computed effect in a controlled HTTPS page, a cross-origin frame and an `about:blank` frame. Open the popup, side panel, Manager, Editor and framed Options. Save and reload the style and a local preference, then export and reimport the JSON backup.

In Mode A, the service worker inspector should report a CSP violation for `await fetch('https://example.com')`. In the webpage's Stylus isolated-world console, send a read-only request for `prefs.get` and verify the wrapped `Blocked content-script access to API.prefs.get` response. The Node suite uses synthetic sender and method fixtures for privileged setter and inherited-method rejection. Record browser versions and any remaining platform-specific checks on issue #10.
