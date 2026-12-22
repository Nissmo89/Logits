#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCHEMA_VERSION = 1;
const MANIFEST_VERSION = 4;
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..');
const contentDir = path.join(repoRoot, 'content');
const problemsDir = path.join(contentDir, 'problems');
const manifestPath = path.join(contentDir, 'manifest.json');
const checkOnly = process.argv.includes('--check');

function collectProblems() {
  const entries = fs.readdirSync(problemsDir, { withFileTypes: true });
  const problems = [];

  for (const entry of entries) {
    let filePath = null;
    let relativePath = null;

    if (entry.isDirectory()) {
      const candidate = path.join(problemsDir, entry.name, 'problem.json');
      if (fs.existsSync(candidate)) {
        filePath = candidate;
        relativePath = `problems/${entry.name}/problem.json`;
      }
    }

    if (!filePath || !relativePath) continue;

    const raw = fs.readFileSync(filePath);
    const parsed = JSON.parse(raw.toString('utf8'));
    if (!parsed || typeof parsed.id !== 'string' || !parsed.id.trim()) {
      throw new Error(`Invalid problem file (missing id): ${relativePath}`);
    }
    if (parsed.id !== entry.name) {
      throw new Error(`Problem id '${parsed.id}' does not match folder '${entry.name}'.`);
    }

    const sha256 = crypto.createHash('sha256').update(raw).digest('hex');
    problems.push({
      id: parsed.id,
      sha256,
      path: relativePath,
    });
  }

  problems.sort((a, b) => a.id.localeCompare(b.id));
  return problems;
}

function loadExistingManifest() {
  if (!fs.existsSync(manifestPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch {
    return null;
  }
}

function main() {
  const problems = collectProblems();
  const existing = loadExistingManifest();
  const existingSig = existing ? JSON.stringify(existing.problems) : null;
  const nextSig = JSON.stringify(problems);

  if (existing && existing.schema_version === SCHEMA_VERSION && existing.version === MANIFEST_VERSION && existingSig === nextSig) {
    console.log(`content/manifest.json is up to date (v${MANIFEST_VERSION}, ${problems.length} problems).`);
    return;
  }

  if (checkOnly) {
    console.error('content/manifest.json is out of date. Run: node tools/build-manifest.mjs');
    process.exit(1);
  }

  const manifest = {
    version: MANIFEST_VERSION,
    schema_version: SCHEMA_VERSION,
    problems,
  };

  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`Wrote content/manifest.json (v${MANIFEST_VERSION}, ${problems.length} problems).`);
}

main();
