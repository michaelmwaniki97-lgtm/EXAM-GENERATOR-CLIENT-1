# Teacher workspace council review

Review date: 1 November 2026. Scope: visual proposal only. No application UI was changed for this design review.

## Process

- The configured `llm-council` CLI could not launch on Windows (`WinError 2` while starting the configured planners). The installed `codex.exe` was found, while Claude and Gemini were exposed through PowerShell/CMD shims. No completed CLI council plan was produced.
- Two independent review agents inspected all eight initial PNG mockups and the visual research notes. They assessed visual fidelity and usability/accessibility separately. Their findings guided the revisions below.
- The final set contains desktop and phone views for dashboard, exam library, profile, and sidebar, plus light and dark dashboard samples.

## Findings and revisions

| Finding | Severity | Revision | Status |
| --- | --- | --- | --- |
| Small, low contrast labels | High | Darkened muted and secondary ink; increased minimum mockup text size. | Improved; final implementation must validate WCAG contrast and text scaling. |
| Buttons and filters too short on phone | High | Primary actions and filter controls now use 44px height. | Revised mockup. |
| Mobile drawer account was off-screen | High | Account and sign out are visible in an anchored footer; a close control and dimmed page are shown. | Revised mockup. |
| Sidebar used identical empty squares | Medium | Replaced with differentiated outline-like navigation glyphs. | Revised mockup; final UI should use one coherent SVG icon family. |
| Mockup implied unsupported activity/status fields | High | “Recently opened” became “Recent work”; “Last updated” became “Created”; “Needs review” became “Draft.” | Revised mockup. |
| Phone exam list lost level and date | Medium | Added level and date to each row. | Revised mockup. |
| Profile copy implied unsupported account behavior | Medium | Marked email as account managed; removed speculative account recovery/document claims and Cancel action. | Revised mockup. |
| Dark mode lacked a review sample | Medium | Added dark dashboard desktop and phone PNGs. | Revised mockup. |
| Tabs read as one label; bell was unclear | Medium | Separated All/Plans/Exams tabs with an active underline and drew a recognizable bell. | Revised mockup. |
| Larger text could collide with phone rows | High | Enlarged row titles, shortened phone exam titles, and kept level/date on a second line. | Revised mockup; verify at 375px during implementation. |

## Constraints for implementation after approval

- Bind dashboard counts, rows, statuses, notifications, and search to actual teacher-owned records. Sample values in the PNGs are illustrative only.
- Derive greeting from the teacher's local time. Treat recent-work shortcuts as links to actual saved records rather than invented assignments.
- Preserve all existing teacher routes and operations while adopting the shell and typography.
- Use at least 16px default body text in the working UI, with smaller labels no lower than 12px and accessible contrast.
- Keep 44px interactive targets on phones, visible focus rings, a scrollable drawer, and a working close/backdrop control.
- Test light and dark appearance, compact layout, enlarged text, keyboard navigation, and desktop/phone screenshots after implementation.
- Implement the states in `INTERACTION_SPEC.md`; the static PNGs show the resting state only.

## Approval gate

Awaiting the user's approval of the visual direction. Do not apply these mockups to application components before that approval.
