#!/usr/bin/env node
import { readFile, stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createPasteReport, createPasteLiveSession, PRIVACY_DISCLOSURE } from './index.mjs';
import { portablePasteHtml } from './report.mjs';

const USAGE = 'npm run paste:verify -- [--source-bundle LOCAL.json] [--html --confirm-export] REQUEST.json|-\n'+
  'Request JSON: {text, sourceType, selections:[{segment_id,claim_id,revision,proposition?}]}\n'+
  'Default: local offline mock. JSON report to stdout. Do not redirect private text to shared files.\n'+
  'Live only: --live --accept-privacy --rights explicitly_cleared --max-requests N plus pinned model, key and budget env.\n'+
  PRIVACY_DISCLOSURE+'\n';

async function boundedJson(path,stdin,max) {
  let bytes;
  if (path === '-') {
    const chunks = []; let size = 0;
    for await (const chunk of stdin) {
      const b = Buffer.from(chunk); size += b.length;
      if (size > max) throw new RangeError('input too large');
      chunks.push(b);
    }
    bytes = Buffer.concat(chunks);
  } else {
    if ((await stat(path)).size > max) throw new RangeError('input too large');
    bytes = await readFile(path);
    if (bytes.length > max) throw new RangeError('input too large');
  }
  return JSON.parse(bytes.toString('utf8'));
}

export async function main(args = process.argv.slice(2), stdin = process.stdin, stdout = process.stdout) {
  const { values:v, positionals:p } = parseArgs({ args, allowPositionals:true, options:{
    help:{type:'boolean'}, 'source-bundle':{type:'string'}, html:{type:'boolean'},
    'confirm-export':{type:'boolean'}, live:{type:'boolean'}, 'accept-privacy':{type:'boolean'},
    rights:{type:'string'}, 'max-requests':{type:'string'}
  } });
  if (v.help) { stdout.write(USAGE); return; }
  if (p.length !== 1 || (v.html && !v['confirm-export']) || v['source-bundle'] === '-' ||
      (!v.live && (v['accept-privacy'] || v.rights || v['max-requests'])))
    throw new TypeError('invalid arguments');
  const request = await boundedJson(p[0],stdin,1_000_000);
  const sourceBundle = v['source-bundle'] ? await boundedJson(v['source-bundle'],stdin,5_000_000) : undefined;
  const liveSession = v.live ? await createPasteLiveSession({ live:true, privacyAccepted:v['accept-privacy'],
    rights:v.rights, maxRequests:Number(v['max-requests']) }) : undefined;
  const report = await createPasteReport(request,{sourceBundle,liveSession});
  stdout.write(v.html ? portablePasteHtml(report,{confirmed:true}) : JSON.stringify(report,null,2)+'\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(()=>{
    // Even JSON parser and provider errors can embed input or secrets.
    console.error('Paste verification failed; check arguments, local input limits, and live authorization/budget if requested. Use --help for usage.');
    process.exitCode = 1;
  });
