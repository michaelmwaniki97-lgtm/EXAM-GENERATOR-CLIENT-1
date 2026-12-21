# Client1 development runtime recovery — 2 November 2026

## Cause and evidence

- The failing `.next/dev/server/pages/_document.js` required `../chunks/ssr/[turbopack]_runtime.js`, but that generated file was absent. The generated manifests for `/teacher/exams`, `/teacher/dashboard`, and `/teacher/notes` were also absent. The repeated 500s came from an inconsistent development output, not from these route components or PostgreSQL.
- The retained development log identifies Next.js 16.3.0. The installed package and current `package.json` use 16.4.3, so the old output was not consistent with the installed runtime.
- Host process inspection found an existing Client1 `next dev` tree listening on 127.0.0.1:3001 and using `.next/dev`. A sandboxed process check had not exposed it. The process was stopped by verified PID and command line before the remaining generated output was isolated. No database test or other Node process was stopped.
- Next 16 uses Turbopack by default. The running command and generated `_document.js` were Turbopack outputs; no Webpack process was found sharing `.next/dev`. Next also warned about a lockfile above the Git repository. The explicit `turbopack.root` now confines file watching and cache validation to this project, as documented in the installed Next guide.

## Changes

- Preserved the damaged development output under ignored `.local/next-dev-forensics-20261102/`, then allowed Next 16.4.3 to regenerate `.next/dev` after the prior server stopped.
- Set `turbopack.root` to the project working directory in `next.config.ts`. The startup warning about the parent lockfile disappeared.
- No Teacher Portal UI, exam engine, PDF logic, records, textbook files, database, or migrations were changed.

## Verification

- Restarted `npm run dev -- --hostname 127.0.0.1 --port 3001` and used the existing authenticated Chrome session. Dashboard, My Exams, Teaching Notes, Question Bank, Create Exam, SBA, Scan to Exam, Branding, Profile, Transactions, and Help rendered without missing-runtime or manifest errors. My Exams showed the existing 18 teacher-owned records. Dashboard, My Exams, Teaching Notes, Question Bank, Create Exam, SBA, and Scan to Exam were checked again after the config change; the server remained on port 3001. The final dev log contained no missing-artifact errors, and the Turbopack runtime and My Exams manifest existed.
- `npm run typecheck`: passed.
- `npm run test:nonintegration`: 873 tests, 870 passed, 2 failed, 1 skipped in the sandbox. The two failures were localhost SMTP `EACCES` and temporary-file storage `EPERM`; both passed when rerun with host access and the repository's `--conditions=react-server` flag (6/6 in the focused rerun). No integration test was run against the original database.
- `npm run build`: the default output was blocked by Windows `EPERM` while unlinking an older generated Canvas native binary in `.next/standalone`. The repository's existing isolated build mode, `CLIENT1_ACCEPTANCE_MODE=1 npm run build`, passed with Next 16.4.3: compilation, TypeScript, 34 static pages, standalone output, and the complete route table. Four previously documented broad filesystem tracing warnings remained in SBA and school-branding storage.

If dependencies change again, stop the identified Client1 dev process before isolating `.next/dev` and restarting. Do not remove generated output while a dev process is using it.
