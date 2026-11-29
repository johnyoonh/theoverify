import { readFile,open,stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { runMatchedAudit } from '../src/evaluation/matched-atlas-audit.mjs';

async function json(path){
  const s=await stat(path);if(!s.isFile()||s.size>8_000_000)throw Error('input file limit');
  const bytes=await readFile(path);if(bytes.length>8_000_000)throw Error('input file limit');
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
async function main(){
  const {values}=parseArgs({options:{atlas:{type:'string'},manifest:{type:'string'},dataset:{type:'string'},
    engines:{type:'string'},out:{type:'string'},'run-local':{type:'boolean',default:false}}});
  if(!values.atlas||!values.manifest||!values.out||
     (values['run-local']?(!values.dataset||!values.engines):Boolean(values.engines)))throw Error('invalid CLI options');
  const [atlas,manifest,dataset]=await Promise.all([json(values.atlas),json(values.manifest),values.dataset?json(values.dataset):null]);
  // The operator explicitly supplies trusted local code. This process is not a sandbox.
  const engines=values['run-local']?(await import(pathToFileURL(resolve(values.engines)).href)).default:[];
  const report=await runMatchedAudit({atlas,manifest,dataset,engines,mode:values['run-local']?'local':'plan'});
  const out=await open(values.out,'wx',0o600);
  try{await out.writeFile(JSON.stringify(report,null,2)+'\n');}finally{await out.close();}
  console.log('Private audit: '+report.rows.length+' prepared units, '+report.blocked.length+' blocked items; no publication.');
}
main().catch(()=>{console.error('Matched audit failed. Check input, profile pins, source rights and unused private output path.');process.exitCode=1;});
