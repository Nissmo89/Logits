#!/usr/bin/env node

import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RULE_FILE = path.join(ROOT, 'problem_creation_rule.md');
const NAMES_FILE = path.join(ROOT, 'content', 'problems', 'problems_name.txt');
const PROBLEMS_DIR = path.join(ROOT, 'content', 'problems');
const ENV_FILE = path.join(ROOT, '.env');
const SOLOLEARN_DIR = path.join(ROOT, 'resource', 'sololearn', 'Code Coach');

function loadDotEnv() {
  if (!fsSync.existsSync(ENV_FILE)) return;
  const text = fsSync.readFileSync(ENV_FILE, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || match[1].startsWith('#')) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[match[1]]) process.env[match[1]] = value;
  }
}

function apiBase() {
  const configured = (process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/$/, '');
  return configured.endsWith('/chat/completions') ? configured.slice(0, -'/chat/completions'.length) : configured;
}

function usage() {
  console.log(`Usage:
  node tools/problem-agent.mjs --name "Check Even or Odd"
  node tools/problem-agent.mjs --index 1
  node tools/problem-agent.mjs --all --start 1 --count 5
  node tools/problem-agent.mjs --source sololearn --index 1
  node tools/problem-agent.mjs --source-dir "resource/sololearn/Code Coach" --all

Options:
  --name NAME       Generate a named problem; may be repeated.
  --index NUMBER    Generate a numbered entry from problems_name.txt; may be repeated.
  --all             Generate every problem in problems_name.txt.
  --source NAME     Use a bundled source collection; currently: sololearn.
  --source-dir PATH Read folder problems from a custom source directory.
  --start NUMBER    1-based starting position for --all (default: 1).
  --count NUMBER    Maximum number to generate with --all.
  --model MODEL     Override OPENROUTER_MODEL.
  --delay-ms NUMBER Wait between requests (default: 500).
  --force           Replace an existing problem.json.
  --dry-run         Print selected prompts without calling OpenRouter.
  --help            Show this help.

Environment:
  .env                  Loaded automatically from the project root.
  OPENROUTER_API_KEY    Required unless --dry-run is used.
  OPENROUTER_MODEL      Primary model; defaults to openrouter/auto.
  OPENROUTER_FALLBACK_MODELS  Comma-separated fallback model ids.
  OPENROUTER_DISCOVER_MODELS  true/false; discover fallbacks when needed (default: true).
  OPENROUTER_FREE_ONLY  true/false; restrict discovered fallbacks to free models (default: true).
  OPENROUTER_BASE_URL   Optional API base or chat-completions URL override.`);
}

function parseArgs(argv) {
  const options = { names: [], indexes: [], all: false, start: 1, count: null, delayMs: 500, force: false, dryRun: false, source: null, sourceDir: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => {
      const next = argv[++i];
      if (!next) throw new Error(`${arg} needs a value`);
      return next;
    };
    if (arg === '--name') options.names.push(value());
    else if (arg === '--index') options.indexes.push(Number.parseInt(value(), 10));
    else if (arg === '--all') options.all = true;
    else if (arg === '--start') options.start = Number.parseInt(value(), 10);
    else if (arg === '--count') options.count = Number.parseInt(value(), 10);
    else if (arg === '--source') options.source = value();
    else if (arg === '--source-dir') options.sourceDir = value();
    else if (arg === '--model') options.model = value();
    else if (arg === '--delay-ms') options.delayMs = Number.parseInt(value(), 10);
    else if (arg === '--force') options.force = true;
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else throw new Error(`Unknown option: ${arg}`);
  }
  for (const field of ['start', 'count', 'delayMs']) {
    if (options[field] !== null && (!Number.isInteger(options[field]) || options[field] < 0)) {
      throw new Error(`--${field.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase())} must be a non-negative integer`);
    }
  }
  if (options.start < 1) throw new Error('--start must be at least 1');
  if (options.source && options.sourceDir) throw new Error('Use either --source or --source-dir, not both.');
  if (options.source && options.source.toLowerCase() !== 'sololearn') throw new Error('Unknown source. Supported source: sololearn.');
  return options;
}

function categoryLabel(value) {
  return value
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
    .replace(/ Problems$/, '');
}

function readProblemNames(text) {
  let category = 'General';
  const entries = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const numbered = trimmed.match(/^\d+\.\s+(.+)$/);
    if (numbered) {
      entries.push({ number: Number.parseInt(trimmed, 10), name: numbered[1].trim(), category });
      continue;
    }
    if (/^[A-Z0-9][A-Z0-9 &-]+$/.test(trimmed)) category = categoryLabel(trimmed);
  }
  return entries;
}

function resolveSourceDir(options) {
  if (options.source === 'sololearn') return SOLOLEARN_DIR;
  if (options.sourceDir) return path.resolve(ROOT, options.sourceDir);
  return null;
}

function preferredSolutionFile(files) {
  const extensionOrder = ['.py', '.js', '.ts', '.java', '.cpp', '.c', '.cs', '.rb', '.swift'];
  return extensionOrder
    .map((extension) => files.find((file) => file.toLowerCase().endsWith(extension)))
    .find(Boolean) || null;
}

function problemDescriptionFromReadme(readme) {
  return readme.split(/^##\s+Solutions\b/im, 1)[0].trim();
}

function clipSourceText(text, maxLength) {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength)}\n\n[Source truncated for model context.]`;
}

async function readFolderProblems(sourceDir) {
  const entries = await fs.readdir(sourceDir, { withFileTypes: true });
  const folders = entries
    .filter((entry) => entry.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name));
  const problems = [];
  for (const [index, folder] of folders.entries()) {
    const folderPath = path.join(sourceDir, folder.name);
    const readmePath = path.join(folderPath, 'readme.md');
    try {
      const readme = await fs.readFile(readmePath, 'utf8');
      const files = (await fs.readdir(folderPath, { withFileTypes: true }))
        .filter((entry) => entry.isFile() && entry.name.toLowerCase() !== 'readme.md')
        .map((entry) => entry.name);
      const solutionFile = preferredSolutionFile(files);
      const solution = solutionFile
        ? await fs.readFile(path.join(folderPath, solutionFile), 'utf8')
        : '';
      problems.push({
        number: index + 1,
        name: folder.name,
        category: 'SoloLearn Code Coach',
        source: {
          directory: path.relative(ROOT, folderPath),
          readme: problemDescriptionFromReadme(readme),
          solutionFile,
          solutionLanguage: solutionFile ? path.extname(solutionFile).slice(1) : null,
          solution
        }
      });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return problems;
}

function slugify(title) {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function selectProblems(entries, options, sourceLabel) {
  if (options.all) {
    const start = options.start - 1;
    const end = options.count === null ? entries.length : start + options.count;
    return entries.slice(start, end);
  }

  const selected = [];
  for (const index of options.indexes) {
    const match = entries.find((entry) => entry.number === index);
    if (!match) throw new Error(`No problem numbered ${index} exists in ${sourceLabel}`);
    selected.push(match);
  }
  for (const requestedName of options.names) {
    const match = entries.find((entry) => entry.name.toLowerCase() === requestedName.toLowerCase());
    if (!match) throw new Error(`Could not find problem named "${requestedName}" in ${sourceLabel}`);
    selected.push(match);
  }
  if (!selected.length) throw new Error('Choose --name, --index, or --all.');
  return [...new Map(selected.map((entry) => [entry.number, entry])).values()];
}

function promptFor(entry, id, rules) {
  const sourceContext = entry.source
    ? `

Use the following local source material as the problem specification. Preserve its input/output behavior, but adapt it to the current Logits contract. The source solution is private authoring reference only: never copy it into starter_code, hints, lesson, or the returned JSON.

--- Source README ---
${clipSourceText(entry.source.readme, 18000)}
--- Reference solution (${entry.source.solutionLanguage || 'not available'}) ---
${entry.source.solution ? clipSourceText(entry.source.solution, 12000) : '[No solution file was available; infer the implementation from the README.]'}
--- End source material ---`
    : '';

  return `Create the Logits problem named "${entry.name}".

Problem id: ${id}
Category: ${entry.category}

Follow the supplied problem_creation_rule.md exactly. The current runtime is Python stdin/stdout only.
Generate beginner-friendly, internally consistent content and test cases. Include at least two visible examples when the problem supports them and several hidden edge cases. Make every expected output correct for the documented input format.

Important output rules:
- Return exactly one JSON object and nothing else.
- Do not use Markdown fences.
- Use the canonical field "difficulty", not "level".
- Use plain text in "description"; do not put HTML tags in it.
- Use string values for test_cases.input and test_cases.expected.
- Keep starter_code learner-facing and reasonably short.
- For one value per line, use direct reads such as a = int(input()).
- For one space-separated list, use list(map(int, input().split())).
- Do not put judge plumbing in starter_code: no sys.stdin.read(), manual token-index parsing, len(data) guards, input try/except wrappers, argparse, JSON decoding, or unnecessary solve()/method signatures.
- Keep lesson code snippets equally direct; do not teach the learner judge plumbing that is not needed in their script.
- Put future judge wrappers only in runner.caller_code; use null for the current stdin runner.
- If source material is supplied, use it to derive accurate examples and hidden tests, but do not expose or reproduce the reference solution.
- Do not create a function-call manifest, a custom checker, or a reference solution yet.
- Set id exactly to "${id}".

The JSON must be ready to save as content/problems/${id}/problem.json.${sourceContext}`;
}

function contentText(choice) {
  const content = choice?.message?.content;
  if (Array.isArray(content)) return content.map((part) => part.text || '').join('');
  return typeof content === 'string' ? content : '';
}

function parseJsonResponse(text) {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error('The model response did not contain a JSON object.');
  }
}

function validateProblem(problem, id) {
  const errors = [];
  const requiredStrings = ['id', 'title', 'difficulty', 'summary', 'description', 'input_format', 'output_format', 'starter_code'];
  for (const field of requiredStrings) {
    if (typeof problem?.[field] !== 'string' || !problem[field].trim()) errors.push(`${field} must be a non-empty string`);
  }
  if (problem?.id !== id) errors.push(`id must be exactly ${id}`);
  if (!['Starter', 'Easy', 'Medium', 'Hard'].includes(problem?.difficulty)) errors.push('difficulty must be Starter, Easy, Medium, or Hard');
  if (!Number.isInteger(problem?.estimated_minutes) || problem.estimated_minutes <= 0) errors.push('estimated_minutes must be a positive integer');
  if (/<\/?[a-z][^>]*>/i.test(problem?.description || '')) errors.push('description must be plain text, not HTML');

  if (!Array.isArray(problem?.examples) || problem.examples.length < 1) errors.push('examples must contain at least one item');
  for (const [index, example] of (problem?.examples || []).entries()) {
    if (typeof example?.input !== 'string' || typeof example?.output !== 'string') errors.push(`examples[${index}] needs string input and output`);
  }

  if (!Array.isArray(problem?.test_cases) || problem.test_cases.length < 2) errors.push('test_cases must contain at least two items');
  const names = new Set();
  let visible = 0;
  let hidden = 0;
  for (const [index, test] of (problem?.test_cases || []).entries()) {
    if (typeof test?.name !== 'string' || !test.name.trim()) errors.push(`test_cases[${index}] needs a name`);
    if (names.has(test?.name)) errors.push(`test_cases has duplicate name ${test.name}`);
    names.add(test?.name);
    if (!['example', 'hidden'].includes(test?.visibility)) errors.push(`test_cases[${index}] visibility must be example or hidden`);
    if (test?.visibility === 'example') visible += 1;
    if (test?.visibility === 'hidden') hidden += 1;
    if (typeof test?.input !== 'string' || typeof test?.expected !== 'string') errors.push(`test_cases[${index}] needs string input and expected`);
  }
  if (!visible) errors.push('test_cases needs at least one visible example');
  if (!hidden) errors.push('test_cases needs at least one hidden case');

  if (!problem?.lesson || typeof problem.lesson.heading !== 'string' || typeof problem.lesson.body !== 'string' || !Array.isArray(problem.lesson.steps) || !problem.lesson.steps.length) {
    errors.push('lesson needs heading, body, and at least one step');
  }
  if (!Array.isArray(problem?.concepts) || !problem.concepts.length) errors.push('concepts must contain at least one item');
  if (!Array.isArray(problem?.flow) || !problem.flow.length) errors.push('flow must contain at least one item');
  if (problem?.runner?.language !== 'python' || problem?.runner?.mode !== 'stdin') errors.push('runner must be Python stdin mode');
  if (problem?.runner?.caller_code !== null) errors.push('runner.caller_code must be null for the current stdin runner');
  const starter = problem?.starter_code || '';
  const forbiddenStarterPatterns = [
    [/import\s+sys\b/i, 'import sys'],
    [/sys\.stdin\s*\.\s*read/i, 'sys.stdin.read'],
    [/argparse|json\.loads|json\.load/i, 'command-line or JSON parsing'],
    [/if\s+len\s*\(/i, 'length guards around input parsing'],
    [/try\s*:/i, 'try/except input wrappers'],
    [/^\s*(?:def\s+solve|class\s+Solution)\b/m, 'an unnecessary solve/class signature']
  ];
  for (const [pattern, label] of forbiddenStarterPatterns) {
    if (pattern.test(starter)) errors.push(`starter_code contains unnecessary ${label}; keep learner input code simple`);
  }
  return errors;
}

function retryableFailure(status, raw) {
  const message = String(raw).toLowerCase();
  return [408, 409, 425, 429, 500, 502, 503, 504].includes(status)
    || /busy|overload|rate.?limit|timeout|temporar|unavailable|capacity|no endpoints/.test(message);
}

async function requestModel({ apiKey, model, systemPrompt, userPrompt }) {
  const response = await fetch(`${apiBase()}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'http://localhost/logits',
      'X-Title': 'Logits problem generator'
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ]
    })
  });
  const raw = await response.text();
  if (!response.ok) {
    const error = new Error(`OpenRouter ${response.status} for ${model}: ${raw.slice(0, 500)}`);
    error.status = response.status;
    error.retryable = retryableFailure(response.status, raw);
    throw error;
  }
  const data = JSON.parse(raw);
  const text = contentText(data.choices?.[0]);
  if (!text) throw new Error('OpenRouter returned no message content.');
  return parseJsonResponse(text);
}

async function discoverModels(apiKey) {
  if (String(process.env.OPENROUTER_DISCOVER_MODELS || 'true').toLowerCase() === 'false') return [];
  const freeOnly = String(process.env.OPENROUTER_FREE_ONLY || 'true').toLowerCase() !== 'false';
  try {
    const response = await fetch(`${apiBase()}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    if (!response.ok) return [];
    const data = await response.json();
    const preference = ['gemini', 'gpt', 'claude', 'deepseek', 'qwen', 'mistral', 'llama'];
    const models = (data.data || [])
      .filter((model) => {
        const input = model.architecture?.input_modalities || [];
        const output = model.architecture?.output_modalities || [];
        const id = String(model.id || '').toLowerCase();
        const free = id.endsWith(':free')
          || (Number(model.pricing?.prompt) === 0 && Number(model.pricing?.completion) === 0);
        const nonText = /image|audio|speech|embedding|rerank|banana|hydrogen|carbon|neon/.test(id);
        return model.id && input.includes('text') && output.includes('text')
          && (model.context_length || 0) >= 12000 && !nonText && (!freeOnly || free);
      })
      .sort((a, b) => {
        const score = (model) => {
          const index = preference.findIndex((name) => model.id.toLowerCase().includes(name));
          return index < 0 ? preference.length : index;
        };
        return score(a) - score(b);
      })
      .slice(0, Number.parseInt(process.env.OPENROUTER_DISCOVER_LIMIT || '6', 10));
    return models.map((model) => model.id);
  } catch {
    return [];
  }
}

async function modelPool(apiKey, primary) {
  const configured = String(process.env.OPENROUTER_FALLBACK_MODELS || '')
    .split(',')
    .map((model) => model.trim())
    .filter(Boolean);
  const discovered = await discoverModels(apiKey);
  return [...new Set([primary, ...configured, ...discovered])];
}

async function generateProblem({ apiKey, models, systemPrompt, userPrompt, id }) {
  const failures = [];
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const problem = await requestModel({ apiKey, model, systemPrompt, userPrompt });
        const errors = validateProblem(problem, id);
        if (errors.length) {
          const error = new Error(`Generated JSON failed validation:\n- ${errors.join('\n- ')}`);
          error.retryable = true;
          throw error;
        }
        return { problem, model };
      } catch (error) {
        failures.push(`${model}: ${error.message}`);
        if (error.status === 401) throw error;
        // 402 usually means the selected route is paid or this account has no credits.
        // Continue to free/discovered fallbacks instead of stopping the batch.
        if (error.status === 402) break;
        if (!error.retryable && attempt === 0) break;
        if (attempt === 0) await wait(1500 * (attempt + 1));
      }
    }
    console.warn(`Model unavailable or invalid; trying the next model after ${model}.`);
  }
  throw new Error(`All model options failed:\n- ${failures.join('\n- ')}`);
}

async function writeProblem(problem, id, force) {
  const folder = path.join(PROBLEMS_DIR, id);
  const file = path.join(folder, 'problem.json');
  try {
    await fs.access(file);
    if (!force) throw new Error(`already exists: ${file}. Use --force to replace it.`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(file, `${JSON.stringify(problem, null, 2)}\n`, { encoding: 'utf8', flag: force ? 'w' : 'wx' });
  return file;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  loadDotEnv();
  const options = parseArgs(process.argv.slice(2));
  if (options.help) return usage();

  const rules = await fs.readFile(RULE_FILE, 'utf8');
  const sourceDir = resolveSourceDir(options);
  const entries = sourceDir
    ? await readFolderProblems(sourceDir)
    : readProblemNames(await fs.readFile(NAMES_FILE, 'utf8'));
  const sourceLabel = sourceDir ? path.relative(ROOT, sourceDir) : NAMES_FILE;
  const selected = selectProblems(entries, options, sourceLabel);
  const model = options.model || process.env.OPENROUTER_MODEL || 'openrouter/auto';
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!options.dryRun && !apiKey) throw new Error('OPENROUTER_API_KEY is required.');
  const models = options.dryRun ? [model] : await modelPool(apiKey, model);

  console.log(`Selected ${selected.length} problem${selected.length === 1 ? '' : 's'}.`);
  if (!options.dryRun) console.log(`Model failover pool: ${models.join(', ')}`);
  let failures = 0;
  for (const entry of selected) {
    const id = slugify(entry.name);
    const userPrompt = promptFor(entry, id, rules);
    console.log(`\n[${entry.number}] ${entry.name} -> ${id}`);
    if (options.dryRun) {
      console.log(userPrompt);
      continue;
    }
    try {
      const result = await generateProblem({ apiKey, models, systemPrompt: rules, userPrompt, id });
      const file = await writeProblem(result.problem, id, options.force);
      console.log(`Wrote ${path.relative(ROOT, file)} using ${result.model}`);
    } catch (error) {
      failures += 1;
      console.error(`Failed: ${error.message}`);
    }
    if (entry !== selected[selected.length - 1] && options.delayMs > 0) await wait(options.delayMs);
  }
  if (failures) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`Problem agent stopped: ${error.message}`);
  process.exitCode = 1;
});
