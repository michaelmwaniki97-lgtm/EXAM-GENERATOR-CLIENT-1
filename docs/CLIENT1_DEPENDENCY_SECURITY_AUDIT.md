# Client1 dependency security audit — 25 October 2026

> Historical pre-remediation snapshot. The reviewed changes and current audit results are in [CLIENT1_SECURITY_REMEDIATION_RESULTS.md](CLIENT1_SECURITY_REMEDIATION_RESULTS.md).

## Scope and result

With the user's explicit approval, I ran `npm audit --json --registry=https://registry.npmjs.org/` against the current lockfile. I also ran `npm audit --omit=dev --json --registry=https://registry.npmjs.org/` and read fixed-version metadata with `npm view` from the **official npm registry only**. Both audit commands exited 1 because vulnerabilities were reported; neither failed to contact the registry. No package was installed, upgraded, published or modified. No source, environment file, credential, teacher file or database content was sent. The JSON reports are `output/dependency-audit-20261025.json` and `output/dependency-audit-production-20261025.json`.

The full audit reports **7 affected package entries: 1 critical, 6 high**. The production-only audit reports **5 entries: 1 critical, 4 high**. A package entry groups multiple underlying advisories: the full report contains 32 distinct GHSA IDs. The package severity is the highest advisory severity for that package; it does not mean every advisory below has that severity. Installed versions and paths came from `package-lock.json` and `npm ls`. Reachability judgments below are based on Client1's current code and planned Linux standalone deployment, not exploit testing. A route that was not found by static inspection is **not** proof that framework internals cannot be invoked.

## Affected packages and smallest proposed remediation

| Package; installed; scope | Severity and dependency path | Client1 exposure | Smallest remediation to review (not applied) |
| --- | --- | --- | --- |
| `next@16.3.0`; direct production | **Critical**; 13 advisories. The planned server is a Linux Next standalone container; Windows is used for local development. | **Material production concern:** Client1 uses App Router Server Actions extensively, and Next serves static pages. The Image Optimization endpoint may be callable even though the app has no `next/image` import; its exploit prerequisites have not been tested. Windows-only RCE is inapplicable to the planned Linux runner but may matter if a development server is exposed. | Review `next@16.4.3`, the non-major fix named by npm, together with matching `eslint-config-next`; rebuild and rerun auth, source, Server Action, image-endpoint, PDF and browser regressions. `npm view` confirms `16.4.3` supports Node `>=20.9.0`. |
| `nodemailer@9.0.5`; direct production | **High**; 11 advisories. | **Narrow but real runtime use:** `lib/email/smtp.ts` sends password-reset mail. Its body and `from` are fixed; `to` is a stored user email. Client1 does not pass attachments, recipient arrays, DKIM options or an application domain allow-list, and uses one configured SMTP URL. Crafted stored addresses or direct auth-route input cannot be dismissed without validation tests. | Review `nodemailer@10.1.4` or newer fixed release. This is a major-version change from the current `^9.0.5` range; test reset delivery, address validation, TLS and failure handling before adoption. Registry metadata says Node `>=20.0.0`. |
| `sharp@0.35.3`; optional transitive production dependency of `next` | **High**; 2 native image-library advisories. `sharp` is present in the standalone output. | **Potential image-processing exposure:** Next's image optimizer can invoke Sharp. Client1 does not import `next/image` or `sharp` in application runtime, but absence of a UI image component does not establish that `/_next/image` is inaccessible. Exploit preconditions for HEIF/SVG processing were not exercised. | The reviewed Next `16.4.3` package declares optional `sharp@^0.35.5`; confirm the refreshed lockfile resolves at least stable `0.35.5` and test image handling. Avoid a separate override unless Next update fails to select a fixed release. |
| `zod@4.4.3`; transitive production via `better-auth` and `openai` | **High**; 1 advisory. | **Potential auth/provider input exposure:** Better Auth handles untrusted auth requests through `/api/auth/[...all]`; app form limits alone do not protect direct API requests. The specific vulnerable oversized constrained-collection schema has not been identified in Client1's live path, so exploit reachability is **unverified**. | Resolve at least `zod@4.6.6` through a compatible parent/lockfile update, then test auth, generation schemas, oversized input rejection and memory behavior. Avoid an override until parent compatibility is checked. |
| `source-map-js@1.2.1`; transitive production via `next → postcss`, also development via Tailwind | **High**; 1 advisory. Present in standalone output. | **No known user-controlled source-map parser:** Client1 exposes no source-map upload or parse route. The known dependency path is CSS/PostCSS processing, normally build-time; mere presence in the image is not proof of runtime exploitability. | Resolve at least `1.2.2` through the Next/PostCSS dependency refresh; verify the production tree and build. Use a narrow override only if a compatible upstream update does not resolve it. |
| `js-yaml@4.3.1`; transitive development via `eslint → @eslint/eslintrc` | **High**; 1 advisory. Excluded by production-only audit. | **Development/CI only.** No Client1 route parses untrusted YAML with this package. It is not installed through the runner's standalone dependency trace. | Review a lockfile update resolving at least `4.3.2` through ESLint's compatible range; keep CI inputs trusted. |
| `brace-expansion@1.1.18` and nested `5.0.9`; transitive development via `eslint/minimatch` and `typescript-eslint/minimatch` | **High package entry**; 3 distinct advisories across both versions, represented as 6 records in npm output. Excluded by production-only audit. | **Development/CI only.** The glob parser is used by tooling, not a Client1 request route. | Resolve the 1.x branch to at least `1.1.21` and the 5.x branch to at least `5.0.12` through compatible toolchain/lockfile updates. |

`next@16.4.3` advertises optional `sharp@^0.35.5`; this makes a combined Next/Sharp remediation plausible, but the result must be checked in the actual lockfile. The current exact `next` and `eslint-config-next` pins are `16.3.0`. No dependency change is authorized in this audit.

## Individual advisory classification and reachability

Every ID below is present in the official npm audit response for the installed version. **Prod** means a production dependency path exists; **Dev** means the finding disappears with `--omit=dev`. “Possible” means Client1 has a relevant route or framework subsystem but this audit did not reproduce the exploit. “No known path” means code inspection found none; it is not a security guarantee. The fix column in the package table applies to each ID in its group.

| Advisory | Severity; scope | Mechanism and Client1 reachability |
| --- | --- | --- |
| `GHSA-p293-qw3h-jr36` | Critical; Prod Next | Windows-hosted unauthenticated RCE. **Not applicable to the planned Linux Docker runner**; possible concern if a Windows development server is exposed. |
| `GHSA-2xp9-vwfh-vxw4` | Critical; Prod Next | AVIF Image Optimization RCE. **Possible framework endpoint**; Client1 does not use `next/image`, but endpoint reachability was not disproved. |
| `GHSA-vcvr-r3jv-pc5j` | Critical; Prod Next | `next/og` ImageResponse RCE. **No known path:** no app import or `ImageResponse` route found. |
| `GHSA-3w37-wq28-93x7` | Moderate; Prod Next | Pending `use cache` fill leaking Draft Mode content. **No known path:** no `use cache` directive found. |
| `GHSA-4jqv-mc3x-m676` | Moderate; Prod Next | Self-hosted SSG/ISR cache poisoning. **Possible:** the production build emits static pages. |
| `GHSA-39w2-rjm5-chcv` | Low; Prod Next package, dev-server behavior | Development MCP endpoint disclosure. **Not a production-server path**; keep local/tunnel development access private. |
| `GHSA-f87g-xv8r-7p7x` | Moderate; Prod Next | Metadata image route disclosure through `dynamicParams` bypass. **No known path:** only a static `app/favicon.ico` was found, not a dynamic metadata image route. |
| `GHSA-mcj8-r9mp-w47p` | Moderate; Prod Next | SSG/ISR cross-user substitution or denial of service. **Possible:** static pages are emitted; tenant-specific impact was not demonstrated. |
| `GHSA-cjq9-62q9-8jv4` | High; Prod Next | Image Optimization SSRF. **Possible framework endpoint**; no remote image patterns are configured, but bypass behavior was not tested. |
| `GHSA-2464-fhr4-w9xwProceed with controlled security remediation based on the completed dependency audit.

Read AGENTS.md and CLIENT1_DEPENDENCY_SECURITY_AUDIT.md first.

Start with Next.js and its associated Sharp/source-map-js dependency paths.

1. Verify the reported fixed versions against the advisory details and current dependency tree.
2. Upgrade to the smallest compatible patched versions, including matching Next.js ESLint configuration where needed.
3. Preserve existing work and avoid unrelated upgrades.
4. Test Server Actions, authentication, route handlers, uploads, image optimization exposure, OCR, PDF generation and checkpoint recovery.
5. Verify whether /_next/image is reachable and whether vulnerable image formats can reach processing code. Use safe, non-exploitative configuration and behavior checks.
6. Run TypeScript, focused tests, full regression, production build and Linux image acceptance.
7. Rerun npm audit and npm audit --omit=dev.

If the Next.js upgrade passes, proceed separately with Nodemailer, then Zod, then development-tool dependencies. Revalidate each stage before proceeding.

For Nodemailer, use bounded, non-malicious malformed-address fixtures and verify recipient validation, password-reset delivery and SMTP TLS configuration.

For Zod, test oversized inputs within safe local resource limits using disposable authentication data.

Do not run npm audit fix --force, weaken security checks, change production data, call paid AI APIs, process real payments or deploy.

Record every dependency change, test result, regression and remaining advisory in docs/CLIENT1_SECURITY_REMEDIATION_RESULTS.md.

Stop and report any compatibility problem that cannot be safely resolved without a broader architectural change.

Keep commercial production NO-GO.
