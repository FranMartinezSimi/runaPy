## Summary

<!-- Describe what this PR changes, why it is needed, and how you tested it. -->

## Related Issue

<!-- Closes #... (Required for new features, UI changes, or non-trivial refactors — unsolicited large PRs may be closed without review.) -->

## AI Assistance

<!-- Disclose any material AI assistance used. You are personally responsible for understanding and verifying every line submitted; unreviewed AI-generated PRs will be closed without review. -->
- [ ] No AI tools were used, OR I have personally read, understood, and tested every line of AI-assisted code in this diff.

## Verification Checklist

- [ ] `pnpm check` passes locally (Vitest + TypeScript/Vite build + Cargo test + Pytest)
- [ ] `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` passes with **0 warnings**
- [ ] Any new/changed UI copy is present in **both** `src/lib/locales/en.ts` and `src/lib/locales/es.ts`
- [ ] Cross-platform `#[cfg(unix)]` / `#[cfg(windows)]` / `#[cfg(target_os = "macos")]` guards are respected
- [ ] `docs/IPC_CONTRACTS.md` and/or `docs/ARCHITECTURE.md` updated if IPC commands, events, or module boundaries changed
