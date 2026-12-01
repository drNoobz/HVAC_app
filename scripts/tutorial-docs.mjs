// Writes the tutorials as plain text, one file per section, for reading outside the app: docs/tutorials.
//
//   npm run tutorial:docs
//
// The text comes from src/tutorials (the same the app shows), so these files are never edited by hand.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(ROOT, 'src/tutorials');
const OUT = join(ROOT, 'docs/tutorials');

function load() {
  const work = mkdtempSync(join(tmpdir(), 'tutorials-'));
  const copy = (from, to) => {
    mkdirSync(to, { recursive: true });
    for (const entry of readdirSync(from, { withFileTypes: true })) {
      if (entry.isDirectory()) copy(join(from, entry.name), join(to, entry.name));
      else if (entry.name.endsWith('.ts'))
        writeFileSync(join(to, entry.name.replace(/\.ts$/, '.js')), ts.transpileModule(readFileSync(join(from, entry.name), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText);
    }
  };
  copy(SOURCE, work);
  try {
    return createRequire(import.meta.url)(join(work, 'index.js'));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

const cell = text => text.replace(/\|/g, '\\|');
const block = item => {
  if (item.kind === 'p') return item.text;
  if (item.kind === 'note') return `> ${item.text}`;
  if (item.kind === 'list') return item.items.map(text => `- ${text}`).join('\n');
  return [item.head, item.head.map(() => '---'), ...item.rows].map(row => `| ${row.map(cell).join(' | ')} |`).join('\n');
};

const { TUTORIALS: tutorials, PROBLEMS: problems } = load();
const index = ['# Tutorials', '', 'The same guides are in the app: **Help**, at the top right of every screen. Written by `npm run tutorial:docs`; don’t edit them here.'];
for (const tutorial of tutorials) {
  const folder = join(OUT, tutorial.id);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  index.push('', `## ${tutorial.title}`, '', tutorial.summary, '');
  const files = tutorial.sections.map((section, i) => `${String(i + 1).padStart(2, '0')}-${section.id}.md`);
  tutorial.sections.forEach((section, i) => {
    index.push(`${i + 1}. [${section.title}](${tutorial.id}/${files[i]}): ${section.summary}`);
    const parts = [`# ${tutorial.title}: ${section.title}`, ...(section.intro ?? []).map(block)];
    section.steps.forEach((step, n) => {
      parts.push(`## ${n + 1}. ${step.title}`);
      if (step.intro) parts.push(step.intro);
      if (step.image) parts.push(`![${step.alt ?? step.title}](../../../public${tutorial.imageDir}/${step.image})`);
      if (step.callouts?.length) parts.push(step.callouts.map((text, c) => `${c + 1}. ${text}`).join('\n'));
      parts.push(...(step.after ?? []).map(block));
    });
    for (const part of section.outro ?? []) parts.push(`## ${part.title}`, ...part.blocks.map(block));
    const links = [['Previous', i - 1], ['Next', i + 1]].filter(([, at]) => tutorial.sections[at]).map(([label, at]) => `${label}: [${tutorial.sections[at].title}](${files[at]})`);
    parts.push(`[All guides](../README.md)${links.length ? ` · ${links.join(' · ')}` : ''}`);
    writeFileSync(join(folder, files[i]), `${parts.join('\n\n')}\n`);
  });
}
writeFileSync(join(OUT, 'problems.md'), `${['# Fix a problem', ...problems.map(block), '[All guides](README.md)'].join('\n\n')}\n`);
index.push('', '## [Fix a problem](problems.md)');
writeFileSync(join(OUT, 'README.md'), `${index.join('\n')}\n`);
console.log(`wrote ${tutorials.reduce((sum, tutorial) => sum + tutorial.sections.length, 0)} sections`);
