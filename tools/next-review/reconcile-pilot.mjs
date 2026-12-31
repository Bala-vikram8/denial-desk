// Read-only check of a sanitized, operator-exported proxy trace report.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
export function reconcile(pilot,rows){
  if(pilot?.caseCount!==8||!Array.isArray(pilot.observations)||pilot.observations.length!==8||!Array.isArray(rows))throw Error('Invalid report shape');
  const obs=pilot.observations;const ids=new Set(obs.map(r=>r.id)),runs=new Set(obs.map(r=>r.run)),responses=new Set(obs.map(r=>r.responseId));
  if(ids.size!==8||runs.size!==8||responses.size!==8||responses.has(null)||obs.some(r=>typeof r.responseId!=='string'||!r.responseId||typeof r.run!=='string'||!r.run||r.outcome!=='correct'))return {passed:false,reason:'Incomplete or unsuccessful client pilot',releaseAuthorized:false};
  const indexed=new Map(rows.map(r=>[r.responseId,r]));
  if(rows.length!==8||indexed.size!==8)return {passed:false,reason:'Missing, duplicate or extra trace',releaseAuthorized:false};
  for(const o of obs){const row=indexed.get(o.responseId);if(!row||row.run!==o.run||row.status!==200||row.evaluation!=='scored'||typeof row.judge!=='string'||!row.judge.trim()||/mock|stub|fixture|fake/i.test(row.judge)||typeof row.score!=='number'||!Number.isFinite(row.score)||row.score<0||row.score>1)return {passed:false,reason:'Trace or real-judge evidence mismatch',releaseAuthorized:false};}
  return {passed:true,matched:8,scope:'Checks supplied sanitized trace metadata, not authenticity or judge calibration',releaseAuthorized:false};
}
async function main(){if(process.argv.length!==4)throw Error('Usage: node tools/next-review/reconcile-pilot.mjs CLIENT.json TRACE-EXPORT.json');const result=reconcile(...await Promise.all(process.argv.slice(2).map(async p=>JSON.parse(await readFile(p,'utf8')))));console.log(JSON.stringify(result));if(!result.passed)process.exitCode=1;}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(e=>{console.error(e.message);process.exitCode=1});
