<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
 
## Browser Testing

When implementing or modifying frontend functionality:

1. Start the development server if it isn't already running.
2. Use Playwright MCP to inspect the running website.
3. Test the functionality you modified through actual browser
   interactions.
4. Check browser console errors and failed network requests.
5. Take screenshots to verify visual appearance.
6. Test responsive layouts at desktop and mobile viewports.
7. Fix any issues discovered and repeat the tests.
8. Do not claim a feature works without actually testing it.
9. When you are finished, stop the development server. Do not leave it running in the background once you're done — it is fine to use it during development, but stop it afterwards.

Use existing project tests where available. Do not modify
tests merely to make failing functionality pass.
