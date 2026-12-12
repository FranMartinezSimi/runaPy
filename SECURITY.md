# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :---: |
| `0.1.x` (latest release) | Yes |

## Security Model Overview

Runa is a **local-first** desktop workbench:
- Code cells execute locally inside your selected Python virtual environment (`.venv` or Runa's base environment).
- IPC uses a private local **Unix Domain Socket** on macOS/Linux and **loopback TCP (`127.0.0.1`)** on Windows—never exposed on external interfaces.
- Workspace file CRUD (`src-tauri/src/env.rs`) canonicalizes paths and enforces strict confinement inside the active workspace directory.
- On-demand AI CLI suggestions (`src-tauri/src/ai_cli/`) execute inside an ephemeral sandbox directory with tools disabled and send **schema-only** RAM summaries (`0` data rows).

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities (such as path traversal, sandbox escape, command injection, or code-signing issues).

Instead, report vulnerabilities privately via:
- **GitHub Security Advisories** ("Report a vulnerability" in the **Security** tab), or
- **Email:** `juanfmartinezsimi@outlook.com` with subject `[Runa Security] <short summary>`.

Include reproduction steps, affected OS/version, and impact. We will acknowledge receipt within 72 hours and coordinate a fix before public disclosure.
