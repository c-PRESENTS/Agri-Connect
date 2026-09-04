---
name: Schema setup
description: How to initialize a fresh AgriConnect development database without conflicting overlapping schema definitions.
---

Treat the current Drizzle schema and the historical SQL migrations as overlapping schema sources, not one ordered migration stream.

**Why:** Replaying both sources in full can stop on duplicate tables, while relying on only one can omit core relations.

**How to apply:** Before changing the bootstrap process, identify which source owns each relation and verify a clean database contains the tables required by the application.

In this project, `drizzle-kit push` may stop for an interactive naming-conflict prompt when run without a TTY. Use targeted, idempotent SQL migrations for known missing relations instead of forcing a broad non-interactive push.

**Why:** A partial push can apply some columns before stopping, leaving the database in a misleading half-updated state.

**How to apply:** Inspect `information_schema` after a failed push, then apply only the migration files that own the missing tables or columns. Any migration using `ON COMMIT DROP` temporary tables must wrap all dependent statements in one explicit transaction.