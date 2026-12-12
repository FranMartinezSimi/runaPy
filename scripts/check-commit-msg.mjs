#!/usr/bin/env node
/**
 * Conventional Commits validator invoked by `.husky/commit-msg`.
 *
 * Allowed types match `docs/CONTRIBUTING.md` plus `release` (used by `scripts/release.mjs`).
 * Zero external npm dependencies.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ALLOWED_TYPES = [
  "feat",
  "fix",
  "refactor",
  "test",
  "docs",
  "chore",
  "ci",
  "perf",
  "build",
  "style",
  "revert",
  "release",
];

export const MAX_HEADER_LENGTH = 100;

const GIT_AUTO_PREFIXES = [
  /^Merge\b/,
  /^Revert\s+"/,
  /^(?:fixup|squash|amend)!\s+/,
];

const HEADER_RE = new RegExp(
  `^(${ALLOWED_TYPES.join("|")})(?:\\(([a-z0-9][a-z0-9._/-]*)\\))?(!)?:\\s+(.+)$`
);

/**
 * Validates a raw Git commit message.
 * @param {string} raw
 * @returns {{ ok: true } | { ok: false; header: string; reason: string }}
 */
export function validateCommitMessage(raw) {
  const lines = String(raw ?? "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => !line.startsWith("#"));

  const header = (lines.find((line) => line.trim().length > 0) ?? "").trim();

  if (!header) {
    return { ok: false, header, reason: "Commit message cannot be empty." };
  }

  if (GIT_AUTO_PREFIXES.some((re) => re.test(header))) {
    return { ok: true };
  }

  if (header.length > MAX_HEADER_LENGTH) {
    return {
      ok: false,
      header,
      reason: `Header is ${header.length} chars (max ${MAX_HEADER_LENGTH}).`,
    };
  }

  const match = HEADER_RE.exec(header);
  if (!match) {
    return {
      ok: false,
      header,
      reason: `Header must follow Conventional Commits: <type>[optional (scope)]: <description>`,
    };
  }

  const description = match[4].trim();
  if (description.length < 3) {
    return {
      ok: false,
      header,
      reason: "Description is too short (min 3 characters).",
    };
  }

  if (description.endsWith(".")) {
    return {
      ok: false,
      header,
      reason: "Do not end the commit subject with a trailing period.",
    };
  }

  return { ok: true };
}

function runCli() {
  const msgFile = process.argv[2];
  if (!msgFile) {
    console.error("Usage: node scripts/check-commit-msg.mjs <commit-msg-file>");
    process.exit(2);
  }

  const raw = fs.readFileSync(msgFile, "utf8");
  const result = validateCommitMessage(raw);
  if (result.ok) {
    process.exit(0);
  }

  console.error("");
  console.error(`✖ Invalid commit message: "${result.header}"`);
  console.error(`  ${result.reason}`);
  console.error("");
  console.error(`  Allowed types: ${ALLOWED_TYPES.join(", ")}`);
  console.error("  Examples:");
  console.error("    feat(worker): stream Arrow batches over UDS");
  console.error("    fix(editor): preserve cursor position on ruff format");
  console.error("    docs: add system and Rust core architecture SVGs");
  console.error("    chore(deps): configure husky commit hooks");
  console.error("");
  process.exit(1);
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  runCli();
}
