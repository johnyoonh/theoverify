import { open, writeFile } from 'node:fs/promises';
import { MAX_BYTES, invariant } from './contract.mjs';
export async function readJson(path, limit = MAX_BYTES) {
  const f = await open(path, 'r');
  try {
    const buffer = Buffer.alloc(limit + 1);
    let total = 0;
    while (total < buffer.length) {
      const { bytesRead } = await f.read(buffer, total, buffer.length - total, null);
      if (!bytesRead) break;
      total += bytesRead;
    }
    invariant(total <= limit, 'file too large');
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0,total)));
  } finally { await f.close(); }
}
// Explicit user-requested local output only; never overwrite or create a log.
export async function writePrivate(path, content) {
  await writeFile(path, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
}
export function parseFlags(args, valueFlags, booleanFlags = []) {
  const out = Object.create(null);
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    invariant(!Object.hasOwn(out,flag), 'duplicate flag');
    if (booleanFlags.includes(flag)) out[flag] = true;
    else {
      invariant(valueFlags.includes(flag) && args[i+1] && !args[i+1].startsWith('--'), 'invalid flag');
      out[flag] = args[++i];
    }
  }
  return out;
}
