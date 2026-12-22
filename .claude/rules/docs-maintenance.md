---
description: What to keep and what to trim when editing docs/
paths:
  - 'docs/**'
---

# Documentation Rules

## Documentation Maintenance

When editing files in `docs/`:

- **Keep all explanations** — code examples, pattern demonstrations, config snippets, checklists, implementation steps, and cross-references are explanations, not clutter
- **Remove exhaustive per-item listings** — if the same pattern is repeated for every instance (e.g., listing every wrapper component's API individually), keep one representative example and summarize the rest
- **Remove true duplicates** — if the same code block or configuration appears twice in a file, keep the more detailed version
- **Replace stale status trackers** — "Implemented / Not Implemented" checklists go stale; replace with a concise summary of what's implemented
- **Remove aspirational schedules** — "Weekly/Monthly/Quarterly" maintenance schedules that aren't enforced by code don't belong in architecture docs
- **Remove stale version footers** — "Last Updated" dates go stale silently. This applies to footers in architecture docs; the `last_updated` front-matter field in `docs/user/` articles is maintained (see `user-docs.md`)
- **Keep related documentation and external resource links** — cross-references help readers navigate the docs
- **Keep examples** — real-world examples are explanations, even if they demonstrate similar patterns; they show different use cases
- **Keep ops debugging commands only if architecture-relevant** — kubectl/snowsql commands belong in runbooks, not architecture docs
- **Remove specific benchmark numbers** — values like "Current: ~1.5MB ✅" go stale and are hard to maintain
