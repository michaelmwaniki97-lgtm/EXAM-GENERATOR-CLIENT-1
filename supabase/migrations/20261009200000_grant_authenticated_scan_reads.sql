-- Scan repositories read under the authenticated runtime role. RLS keeps every
-- row owner-scoped; mutations continue to require the trusted service_role path.
grant select on public.teacher_scan_sessions,
  public.teacher_scan_pages,
  public.teacher_scan_page_versions,
  public.teacher_scan_crops,
  public.teacher_scan_evidence_revisions,
  public.teacher_scan_evidence_selections
to authenticated;
