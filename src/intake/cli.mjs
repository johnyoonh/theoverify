#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parsePaste, SOURCE_TYPES } from './parse.mjs';
import { createIntakePreview } from './report.mjs';

const usage = 'TheoVerify local intake (no model calls, no doctrinal verdicts)\n' +
  '  node src/intake/cli.mjs FILENAME [sermon|conversation|ai_chat|other]\n' +
  '  node src/intake/cli.mjs - [sermon|conversation|ai_chat|other]   # stdin\n' +
  'Output to stdout; do not redirect private material to a shared file.\n';
export async function main(args = process.argv.slice(2), stdin = process.stdin, stdout = process.stdout) {
  const [path, sourceType = 'other', ...rest] = args;
  if (!path || rest.length || !SOURCE_TYPES.includes(sourceType)) throw new TypeError(usage);
  let text;
  if (path === '-') {
    const parts = [];
    for await (const part of stdin) parts.push(part);
    text = Buffer.concat(parts.map(x => typeof x === 'string' ? Buffer.from(x) : x)).toString('utf8');
  } else {
    text = await readFile(path, 'utf8');
  }
  stdout.write(JSON.stringify(createIntakePreview(parsePaste({ text, sourceType })), null, 2) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
