#!/usr/bin/env node
/**
 * Runa local release helper (`pnpm release <version>`).
 *
 * Keeps `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml`
 * strictly in sync, runs `pnpm check`, commits `release: v<version>`, and creates
 * the annotated Git tag `v<version>` so pushing triggers GitHub Actions builds
 * for macOS (aarch64 + x86_64), Linux (AppImage + deb), and Windows once enabled.
 *
 * Usage:
 *   pnpm release 0.1.1
 *   pnpm release 0.1.1 --dry-run
 *   pnpm release 0.2.0-beta.1 --skip-check
 */

import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

function usage() {
  console.log(`Usage: pnpm release <version> [--dry-run] [--skip-check] [--allow-dirty]

Examples:
  pnpm release 0.1.1
  pnpm release 0.2.0-beta.1 --dry-run
`);
}

function run(cmd, opts = {}) {
  return execSync(cmd, {
    cwd: ROOT,
    stdio: opts.capture ? "pipe" : "inherit",
    encoding: "utf8",
  });
}

function updateJsonVersion(relPath, nextVersion, dryRun) {
  const full = path.join(ROOT, relPath);
  const raw = fs.readFileSync(full, "utf8");
  const data = JSON.parse(raw);
  const prev = data.version;
  data.version = nextVersion;
  const formatted = JSON.stringify(data, null, 2) + "\n";
  if (!dryRun) {
    fs.writeFileSync(full, formatted, "utf8");
  }
  console.log(`  ${relPath}: ${prev} -> ${nextVersion}`);
}

function updateCargoTomlVersion(relPath, nextVersion, dryRun) {
  const full = path.join(ROOT, relPath);
  const raw = fs.readFileSync(full, "utf8");
  // Replace only the first `version = "..."` inside `[package]`
  let replaced = false;
  let prev = "unknown";
  const next = raw.replace(
    /^(\[package\][\s\S]*?^version\s*=\s*")([^"]+)(")/m,
    (_m, pre, oldVer, post) => {
      replaced = true;
      prev = oldVer;
      return `${pre}${nextVersion}${post}`;
    }
  );
  if (!replaced) {
    throw new Error(`Could not find [package] version in ${relPath}`);
  }
  if (!dryRun) {
    fs.writeFileSync(full, next, "utf8");
  }
  console.log(`  ${relPath}: ${prev} -> ${nextVersion}`);
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("-h") || args.includes("--help")) {
    usage();
    process.exit(args.length === 0 ? 1 : 0);
  }

  const versionArg = args.find((a) => !a.startsWith("-"))?.replace(/^v/, "");
  const dryRun = args.includes("--dry-run");
  const skipCheck = args.includes("--skip-check");
  const allowDirty = args.includes("--allow-dirty");

  if (!versionArg || !SEMVER_RE.test(versionArg)) {
    console.error(
      `Invalid version "${versionArg ?? ""}". Expected semver like 0.1.1 or 0.2.0-beta.1`
    );
    process.exit(1);
  }

  const tag = `v${versionArg}`;

  // 1. Check git cleanliness unless --allow-dirty or --dry-run
  if (!dryRun && !allowDirty) {
    const status = run("git status --porcelain", { capture: true }).trim();
    if (status) {
      console.error(
        "Working tree has uncommitted changes. Commit/stash them first (or pass --allow-dirty)."
      );
      process.exit(1);
    }
  }

  // 2. Ensure tag doesn't already exist
  const existingTag = run(`git tag -l "${tag}"`, { capture: true }).trim();
  if (existingTag === tag) {
    console.error(`Tag ${tag} already exists locally.`);
    process.exit(1);
  }

  console.log(
    dryRun
      ? `[dry-run] Would bump Runa to ${versionArg} (${tag}):`
      : `Bumping Runa to ${versionArg} (${tag}):`
  );
  updateJsonVersion("package.json", versionArg, dryRun);
  updateJsonVersion("src-tauri/tauri.conf.json", versionArg, dryRun);
  updateCargoTomlVersion("src-tauri/Cargo.toml", versionArg, dryRun);

  if (dryRun) {
    console.log("\n[dry-run] No files modified, no commit or tag created.");
    return;
  }

  // 3. Run full verification suite before committing/tagging
  if (!skipCheck) {
    console.log("\nRunning pnpm check...");
    run("pnpm check");
  }

  // 4. Commit version bump + Cargo.lock (if touched by cargo test) and create annotated tag
  run(
    "git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock"
  );
  run(`git commit -m "release: ${tag}"`);
  run(`git tag -a "${tag}" -m "Runa ${tag}"`);

  const branch = run("git rev-parse --abbrev-ref HEAD", { capture: true }).trim();
  console.log(`\nRelease ${tag} prepared locally!`);
  console.log("Push to trigger GitHub Actions release builds (macOS + Linux):");
  console.log(`  git push origin ${branch} && git push origin ${tag}`);
}

main();
