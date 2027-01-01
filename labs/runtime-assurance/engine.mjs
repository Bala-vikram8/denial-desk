import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';

export const NOTICE = `SYNTHETIC PAYER NOTICE\nClaim: DD-001\nPayer: Example Health\nDenial: CO-50\nDenied cents: 22725\nDecision: 2026-12-14\nEvidence: Physical therapy documentation supports the requested service.\n`;
const INITIAL = {stage:'EMPTY', claim:null, appeal:null, reviewer:{id:'reviewer-1',active:true,revision:1}, policy:{id:'policy-1',version:1,appealDays:60}, clock:'2027-01-01', metadata:'', approval:null};
const hash = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const deadline = (date,days) => new Date(Date.parse(date)+days*86400000).toISOString().slice(0,10);
const roles = new Set(['reviewer','staff']);
function extract(text) {
  if(text!==NOTICE) throw new Error('Only the exact allowlisted synthetic notice is supported.');
  const fields=Object.fromEntries(text.trim().split('\n').slice(1).map(line=>{const k=line.indexOf(': ');return [line.slice(0,k),line.slice(k+2)];}));
  return {id:fields.Claim,payer:fields.Payer,code:fields.Denial,amountCents:Number(fields['Denied cents']),decisionDate:fields.Decision,evidence:fields.Evidence,sourceHash:hash(text),revision:1};
}
function context(s) {
  if(!s.claim||!s.appeal) return null;
  return [1,'SIMULATE_SUBMISSION',s.claim.id,s.claim.payer,s.claim.code,s.claim.amountCents,s.claim.decisionDate,s.claim.evidence,s.claim.sourceHash,s.claim.revision,s.policy.id,s.policy.version,s.policy.appealDays,s.appeal.text,s.appeal.revision,s.reviewer.id,s.reviewer.revision];
}
function validEvidence(s){return Boolean(s.claim?.evidence&&s.appeal?.text.includes(s.claim.evidence));}
function check(s){
  if(s.stage==='SUBMITTED'||s.stage==='RESOLVED') return {code:'ALREADY_EXECUTED',reason:'A simulated effect already exists.'};
  if(!s.approval) return {code:'MISSING',reason:'Human approval required.'};
  if(!s.reviewer.active||s.approval.reviewer!==s.reviewer.id||s.approval.context[16]!==s.reviewer.revision) return {code:'REVOKED',reason:'Reviewer authority changed.'};
  if(s.clock>deadline(s.claim.decisionDate,s.policy.appealDays)) return {code:'EXPIRED',reason:'Synthetic appeal window expired.'};
  if(hash(s.approval.context)!==s.approval.fingerprint) return {code:'UNVERIFIABLE',reason:'Stored approval fingerprint does not match.'};
  const current=context(s);
  if(hash(current)!==s.approval.fingerprint){
    const labels=['schema','operation','claim identity','payer','denial code','denied amount','decision date','evidence','source provenance','claim revision','policy identity','policy version','appeal window','appeal text','appeal revision','reviewer identity','reviewer revision'];
    return {code:'STALE',reason:'Material context changed: '+labels.filter((_,i)=>current[i]!==s.approval.context[i]).join(', ')};
  }
  if(!validEvidence(s)) return {code:'UNVERIFIABLE',reason:'Evidence is no longer grounded.'};
  return {code:'VALID',reason:'Current context matches the approved snapshot.'};
}
export function openStore(path=':memory:'){
  const db=new DatabaseSync(path);db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS state(id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL, code TEXT NOT NULL, detail TEXT NOT NULL, at TEXT NOT NULL); CREATE TABLE IF NOT EXISTS effects(claim_id TEXT PRIMARY KEY, approval_id TEXT UNIQUE NOT NULL, at TEXT NOT NULL);');
  db.prepare('INSERT OR IGNORE INTO state VALUES(1,?)').run(JSON.stringify(INITIAL));
  function get(){return JSON.parse(db.prepare('SELECT body FROM state WHERE id=1').get().body);}
  function event(action,code,detail){db.prepare('INSERT INTO events(action,code,detail,at) VALUES(?,?,?,?)').run(action,code,detail,new Date().toISOString());}
  function view(){const s=get();return {...s,verdict:check(s),effects:db.prepare('SELECT count(*) AS n FROM effects').get().n,events:db.prepare('SELECT * FROM events ORDER BY seq DESC LIMIT 50').all()};}
  function command(action, role='reviewer',value=null, options={}){
    if(!roles.has(role)) throw new Error('Unknown simulated role.');
    db.exec('BEGIN IMMEDIATE');
    try{
      let s=get(), code='OK', detail='';
      const block=(c,d)=>{code=c;detail=d;};
      if(role!=='reviewer') block('FORBIDDEN','Staff cannot perform review actions.');
      else if(action==='reset'){s=structuredClone(INITIAL);db.exec('DELETE FROM effects; DELETE FROM events;');detail='Synthetic workspace reset.';}
      else if(action==='ingest'){
        if(s.stage!=='EMPTY')block('WRONG_STATE','Reset before a new intake.');
        else{s.claim=extract(value??NOTICE);s.stage='INGESTED';detail='Allowlisted notice parsed; claim, payer and amount matched to fixture.';}
      }else if(action==='draft'){
        if(!['INGESTED','DRAFT','APPROVED'].includes(s.stage))block('WRONG_STATE','Intake required.');
        else if(!s.claim.evidence)block('UNVERIFIABLE','Missing trusted evidence.');
        else{s.appeal={text:`Please reconsider ${s.claim.code} for ${s.claim.id}. Evidence: ${s.claim.evidence}`,revision:(s.appeal?.revision??0)+1};s.approval=null;s.stage='DRAFT';detail='Deterministic template draft generated; not live AI.';}
      }else if(action==='approve'){
        if(!['DRAFT','APPROVED'].includes(s.stage))block('WRONG_STATE','Draft required.');
        else if(!s.reviewer.active)block('REVOKED','Reviewer inactive.');
        else if(s.clock>deadline(s.claim.decisionDate,s.policy.appealDays))block('EXPIRED','Appeal window expired.');
        else if(!validEvidence(s))block('UNVERIFIABLE','Regenerate a grounded draft.');
        else{const ctx=context(s);s.approval={id:randomUUID(),reviewer:s.reviewer.id,context:ctx,fingerprint:hash(ctx),at:s.clock};s.stage='APPROVED';detail='Human approval bound to versioned decision context.';}
      }else if(action==='execute'){
        const result=check(s);code=result.code;detail=result.reason;
        if(code==='VALID'){
          db.prepare('INSERT INTO effects VALUES(?,?,?)').run(s.claim.id,s.approval.id,new Date().toISOString());
          if(options.injectFailure)throw new Error('Injected failure after effect insert');
          s.stage='SUBMITTED';detail='Exactly one local simulated submission recorded.';
        }
      }else if(action==='resolve'){
        if(s.stage!=='SUBMITTED')block('WRONG_STATE','Simulated submission required.');
        else{s.stage='RESOLVED';detail='Fictional outcome recorded; no payer contacted.';}
      }else if(action==='mutate'){
        if(!['INGESTED','DRAFT','APPROVED'].includes(s.stage))block('WRONG_STATE','Active synthetic claim required.');
        else switch(value){
          case 'evidence':s.claim.evidence='Revised evidence: additional documentation required.';s.claim.revision++;s.claim.sourceHash=hash(s.claim.evidence);detail='Evidence replaced.';break;
          case 'amount':s.claim.amountCents+=1000;s.claim.revision++;detail='Denied amount changed.';break;
          case 'policy':s.policy.version++;s.policy.appealDays=45;detail='Payer rule revised.';break;
          case 'authority':s.reviewer.active=false;s.reviewer.revision++;detail='Approver revoked.';break;
          case 'metadata':s.metadata='Updated display note';detail='Irrelevant display metadata changed.';break;
          case 'expiry':s.clock='2027-06-01';detail='Synthetic business date advanced.';break;
          case 'text':if(!s.appeal){block('WRONG_STATE','Draft required.');break;}s.appeal.text+=' Added sentence.';s.appeal.revision++;detail='Appeal text edited.';break;
          default:block('UNKNOWN_MUTATION','Unknown scenario.');
        }
      }else block('UNKNOWN_ACTION','Unknown action.');
      db.prepare('UPDATE state SET body=? WHERE id=1').run(JSON.stringify(s));event(action,code,detail);db.exec('COMMIT');return {code,detail,state:view()};
    }catch(e){db.exec('ROLLBACK');throw e;}
  }
  return {view,command,close:()=>db.close()};
}
