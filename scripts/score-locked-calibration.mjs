import { readFile,open,stat } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { evaluateLocked } from '../src/evaluation/locked-calibration.mjs';
async function json(path){
 const s=await stat(path);if(!s.isFile()||s.size>20_000_000)throw Error('input limit');
 const b=await readFile(path);if(b.length>20_000_000)throw Error('input limit');
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));
}
async function main(){
 const {values}=parseArgs({options:{gold:{type:'string'},protocol:{type:'string'},predictions:{type:'string'},
   'protocol-fingerprint':{type:'string'},out:{type:'string'}}});
 if(!values.gold||!values.protocol||!values.predictions||!values['protocol-fingerprint']||!values.out)throw Error('options');
 const [gold,protocol,predictions]=await Promise.all([json(values.gold),json(values.protocol),json(values.predictions)]);
 const report=evaluateLocked({gold,protocol,predictions,expectedProtocolFingerprint:values['protocol-fingerprint']});
 const out=await open(values.out,'wx',0o600);
 try{await out.writeFile(JSON.stringify(report,null,2)+'\n');}finally{await out.close();}
 console.log('Private locked calibration complete; no publication authorization.');
}
main().catch(()=>{console.error('Locked calibration failed: check frozen protocol, independent gold, prediction identities and private output path.');process.exitCode=1;});
