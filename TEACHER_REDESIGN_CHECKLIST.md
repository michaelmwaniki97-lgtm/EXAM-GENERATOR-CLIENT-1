# Client1 Teacher Portal redesign checklist

**2 November update:** The user approved the current Teacher Portal appearance and froze visual redesign work. This older checklist is retained as history; its “Pending” cells are not authorization to restyle pages. Current route and functional verification statuses are in `TEACHER_FEATURE_MATRIX.md` and `TEACHER_TEST_RESULTS.md`.

Approved source: `design-review/teacher-workspace/`. Statuses refer to visual implementation and authenticated browser verification, not the older workflow feature matrix. **Blocked** means a required environment or record was unavailable; route rendering alone does not prove its workflow.

| Route / flow | Visual implementation | Desktop browser | Phone browser | Functional check / note |
| --- | --- | --- | --- | --- |
| Shared sidebar, header, search and command palette | Implemented | Verified | Verified | Teacher-owned links, mobile drawer and Escape checked |
| `/teacher/dashboard` | Implemented | Verified | Verified | Exact owner-scoped counts and saved-plan rows; tabs checked |
| `/teacher/exams` saved plans and exam library | Pending | Pending | Pending | |
| `/teacher/exams/new` seven-step wizard, review and generation states | Pending | Pending | Pending | Live provider generation blocked by invalid key |
| `/teacher/exams/[id]` details and PDF preview | Pending | Pending | Pending | Requires generated owned exam |
| `/teacher/exams/[id]/edit` | Pending | Pending | Pending | Requires generated owned exam |
| `/teacher/exams/[id]/marking-scheme` | Pending | Pending | Pending | Requires generated owned exam |
| `/teacher/question-bank` list and filters | Pending | Pending | Pending | |
| `/teacher/question-bank/[id]` detail, approval, lock and history | Pending | Pending | Pending | Requires owned question |
| `/teacher/scan-to-exam` collection/page/review/archive | Pending | Pending | Pending | Owned synthetic collection exists |
| `/teacher/sba` task library | Pending | Pending | Pending | |
| `/teacher/sba/new` task creation | Pending | Pending | Pending | |
| `/teacher/sba/[id]` task and learner list | Pending | Pending | Pending | Owned synthetic task exists |
| `/teacher/sba/[id]/edit` | Pending | Pending | Pending | |
| `/teacher/sba/records/[id]` evidence and scoring | Pending | Pending | Pending | Owned synthetic learner record exists |
| `/teacher/notes` upload and management | Pending | Pending | Pending | |
| `/teacher/profile` | Pending | Pending | Pending | |
| `/teacher/branding` | Pending | Pending | Pending | |
| `/teacher/notifications` | Pending | Pending | Pending | |
| `/teacher/appearance` | Pending | Pending | Pending | Saved light/comfortable/normal observed |
| `/teacher/search` and Ctrl/⌘+K dialog | Pending | Pending | Pending | Permission-aware search previously verified |
| `/teacher/help` and onboarding | Pending | Pending | Pending | Tour/report previously verified |
| `/teacher/transactions` | Pending | Pending | Pending | Merchant settlement unavailable |

## Screenshot artifacts

First pass: `output/teacher-ui-20261101/dashboard-desktop-actual.jpg`, `dashboard-mobile-full-actual.jpg`, `sidebar-mobile-actual.jpg`. These use the disposable audit teacher and real saved records.
