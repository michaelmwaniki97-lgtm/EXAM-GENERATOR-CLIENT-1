# Kenya school source pack

This directory is intentionally separate from the application’s textbook storage and RAG workflow.

`scripts/collect-kenya-school-sources.ps1` only writes verified document files below `downloads/` and local catalogues below `manifests/`. It does not import application code and does not extract text, chunk documents, create embeddings, write to any database or vector index, call an AI API, or change configuration.

The collection plan includes official KICD curriculum-design and approved-material sources, official KNEC assessment references, and thirteen Kenya Education Cloud grade/form discovery branches. A Kenya Education Cloud document is accepted only when its visible source-page/link context identifies both a permitted student-book role and the requested grade/form; ordinary publicly accessible books retain `PUBLICLY_ACCESSIBLE_RIGHTS_REVIEW_BEFORE_RAG` status.

Run a non-downloading plan check:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/collect-kenya-school-sources.ps1
```

Only after review and approval, run the local collector:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/collect-kenya-school-sources.ps1 -Collect
```

No item is `AUTHORIZED_FOR_RAG` unless a separate rights review explicitly grants that status.
