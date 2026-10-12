---
name: Browser-test runtime
description: The local E2E browser may be unavailable even while Replit preview screenshots work.
---

**Rule:** Treat a Playwright launch failure caused by a missing browser executable as an environment prerequisite issue, not an app regression. Use type checks, focused unit tests, build verification, and the Replit preview for what they can verify; report the E2E limitation explicitly.

**Why:** This workspace's browser automation could not find its configured Chrome executable, while the Replit preview screenshot service still rendered the app normally.

**How to apply:** If browser launch fails before a test reaches the app, do not change app code to mask it. Only install or reconfigure a browser when running browser automation is required.
