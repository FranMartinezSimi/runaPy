## Summary

<!-- Describe what this PR changes and why. -->

## Related Issue

<!-- Closes #... -->

## Verification Checklist

- [ ] `pnpm check` passes locally (Vitest + TypeScript/Vite build + Cargo test + Pytest)
- [ ] `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` passes with **0 warnings**
- [ ] Any new/changed UI copy is present in **both** `src/lib/locales/en.ts` and `src/lib/locales/es.ts`
- [ ] Cross-platform `#[cfg(unix)]` / `#[cfg(windows)]` / `#[cfg(target_os = "macos")]` guards are respected
- [ ] `docs/IPC_CONTRACTS.md` and/or `docs/ARCHITECTURE.md` updated if IPC commands, events, or module boundaries changed
