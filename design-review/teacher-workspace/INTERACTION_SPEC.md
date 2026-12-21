# Teacher workspace interaction specification

This describes the behavior represented by the static mockups. It is part of the approval review, not an implemented UI.

## Navigation

- Desktop: persistent grouped sidebar. Active route has a neutral background, darker label and `aria-current="page"`.
- Phone: 44px menu control opens a scrollable drawer over a 50% scrim. The 44px close control, Escape, and backdrop close it. Focus enters the drawer and returns to the menu control when closed. Account actions remain reachable at the bottom.
- Keyboard focus uses a 2px olive outline with 2px offset in both themes. Hover changes only the local row background; motion is limited to a 150ms color transition and reduced-motion is respected.

## Search and command palette

- Search control and Ctrl/⌘+K open the same dialog. Focus starts in its search field; Escape closes it.
- Empty query shows common actions: create exam, open saved plans, question bank, help. Search results appear only when teacher-owned or authorized by source permissions.
- While searching, show a concise “Searching…” state. Empty results say “No results in your workspace.” Server errors offer Retry and keep the query.
- Arrow keys move through results; Enter opens the highlighted result. Result type and source are visible as text, not color alone.

## Dashboard and exam library

- Greeting follows the teacher’s local time. Name and school come from the account profile; missing values have neutral fallback copy.
- Counts must come from exact owner-scoped queries. Do not display a capped recent-list length as a total. If exact counts are unavailable, remove that counter.
- Recent work is ordered by the persisted creation or modification date used in the label. Each row opens an existing plan or exam.
- Library filters change the visible list and selected state. Show loading, empty and failed states. Counts reflect the filtered owner-scoped records.
- Statuses use persisted states such as Draft and Generated. No inferred “needs review” badge unless a real review state exists.

## Profile and preferences

- Email is identified as account managed and is not an editable profile field. Editable fields use persistent labels and inline validation.
- Save disables only while pending, keeps entered values on failure, shows the error beside the field where possible, and announces success through an `aria-live` region.
- Appearance choices preview locally, then save to the teacher account. System follows the OS preference; light and dark have separate contrast checks. Compact layout preserves 44px phone targets. Text-size options reflow instead of clipping.

## Notifications and help

- Bell badge is the count of unread, teacher-relevant events. Read/unread changes persist across reload and login. Only actual published announcements, completed jobs and meaningful alerts appear.
- Help links open the relevant workflow. Report-problem submission shows pending, success and recoverable failure states. The welcome tour can be skipped and its completion persists.
