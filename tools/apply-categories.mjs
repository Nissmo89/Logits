import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const registryPath = path.join(root, 'content', 'categories.json');
const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
const assignments = registry.problems;
const problemDirs = fs.readdirSync(path.join(root, 'content', 'problems'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

const missing = problemDirs.filter((id) => !assignments[id]);
const unknown = Object.values(assignments).filter((id) => !registry.categories.some((category) => category.id === id));
if (missing.length || unknown.length) {
  throw new Error(`Category registry is invalid. Missing: ${missing.join(', ')}; unknown: ${unknown.join(', ')}`);
}

for (const id of problemDirs) {
  const file = path.join(root, 'content', 'problems', id, 'problem.json');
  const problem = JSON.parse(fs.readFileSync(file, 'utf8'));
  problem.category = registry.categories.find((category) => category.id === assignments[id]).name;
  fs.writeFileSync(file, `${JSON.stringify(problem, null, 2)}\n`);
}

console.log(`Assigned ${problemDirs.length} problems to ${registry.categories.length} categories.`);
