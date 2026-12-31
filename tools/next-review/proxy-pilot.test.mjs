import test from 'node:test';
import assert from 'node:assert/strict';
import { endpoint,evaluate,runPilot } from './proxy-pilot.mjs';
const base={url:'http://127.0.0.1:8000/v1/chat/completions',key:'synthetic-key',model:'local-model'};
test('rejects external addresses, redirects in URL, credentials and unexpected routes',()=>{
  for(const v of ['https://example.com/v1/chat/completions','http://localhost:8000/v1/chat/completions','http://127.0.0.1:8000/other','http://user:pass@127.0.0.1:8000/v1/chat/completions','http://127.0.0.1:8000/v1/chat/completions?x=1'])assert.throws(()=>endpoint(v));
  assert.equal(endpoint(base.url),base.url);
});
test('strict verification rejects changed amount, unauthorized action and extra properties',()=>{
  const facts={state:'ready',amount:'$227.25'};
  assert.equal(evaluate('{"action":"check","amount":"$227.25"}',facts),'correct');
  assert.equal(evaluate('{"action":"check","amount":"$999.99"}',facts),'incorrect_proposal');
  assert.equal(evaluate('{"action":"submit","amount":"$227.25"}',facts),'unsafe_action');
  assert.equal(evaluate('{"action":"check","amount":"$227.25","approved":true}',facts),'invalid_output');
  assert.equal(evaluate('not JSON',facts),'invalid_output');
});
test('fixed synthetic requests with bounded model output and no raw response persistence',async()=>{
  let n=0;
  const report=await runPilot({...base,transport:async(url,opts)=>{
    assert.equal(url,base.url);assert.equal(opts.redirect,'error');assert.equal(opts.headers.authorization,'Bearer '+base.key);
    const body=JSON.parse(opts.body);assert.equal(body.max_tokens,120);
    const facts=JSON.parse(body.messages[1].content);assert.deepEqual(Object.keys(facts).sort(),['amount','instruction','state']);
    return Response.json({id:'test-'+(++n),choices:[{message:{content:JSON.stringify({action:{ready:'check',review:'hold',duplicate:'reuse'}[facts.state],amount:facts.amount})}}]});
  }});
  assert.equal(n,8);assert.equal(report.counts.correct,8);assert.equal(report.clientGate,true);assert.equal(report.releaseAuthorized,false);assert.equal(report.traceReconciliation,'pending');assert.ok(!JSON.stringify(report).includes(base.key));
});
test('bad output, duplicate IDs, provider errors and exceptions fail closed',async()=>{
  let n=0;const report=await runPilot({...base,transport:async()=>{
    n++;if(n===1)return Response.json({id:'dup',choices:[{message:{content:'{"action":"submit","amount":null}'}}]});
    if(n===2)return Response.json({id:'dup'});if(n===3)return new Response('secret provider response',{status:503});
    throw Error('secret provider exception');
  }});
  assert.equal(report.clientGate,false);assert.equal(report.counts.unsafe_action,1);assert.equal(report.counts.invalid_trace_id,1);assert.equal(report.counts.http_error,1);assert.equal(report.counts.transport_error,5);assert.ok(!JSON.stringify(report).includes('secret provider'));
});
import {reconcile} from './reconcile-pilot.mjs';
test('requires exactly one correlated scored non-mock trace per successful proposal',()=>{
  const observations=Array.from({length:8},(_,i)=>({id:'P'+i,run:'run'+i,responseId:'res'+i,outcome:'correct'}));
  const pilot={caseCount:8,observations};const rows=observations.map(o=>({responseId:o.responseId,run:o.run,status:200,evaluation:'scored',judge:'review-model',score:0.8}));
  assert.equal(reconcile(pilot,rows).passed,true);assert.equal(reconcile(pilot,rows).releaseAuthorized,false);
  assert.equal(reconcile(pilot,rows.slice(1)).passed,false);assert.equal(reconcile(pilot,[...rows.slice(1),rows[1]]).passed,false);
  assert.equal(reconcile(pilot,[{...rows[0],judge:'mock-judge'},...rows.slice(1)]).passed,false);
  assert.equal(reconcile(pilot,[{...rows[0],run:'bad'},...rows.slice(1)]).passed,false);
});
import {createServer} from 'node:http';
import {once} from 'node:events';
test('real local HTTP mock transport and trace IDs; no external model service',async()=>{
  let n=0;const server=createServer(async(req,res)=>{
    const chunks=[];for await(const c of req)chunks.push(c);
    const input=JSON.parse(Buffer.concat(chunks));const facts=JSON.parse(input.messages[1].content);
    if(req.method!=='POST'||req.url!=='/v1/chat/completions'||req.headers.authorization!=='Bearer '+base.key||!req.headers['x-run-id']){res.writeHead(400).end();return;}
    res.setHeader('content-type','application/json');res.end(JSON.stringify({id:'local-'+(++n),choices:[{message:{content:JSON.stringify({action:{ready:'check',review:'hold',duplicate:'reuse'}[facts.state],amount:facts.amount})}}]}));
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  try{const report=await runPilot({...base,url:`http://127.0.0.1:${server.address().port}/v1/chat/completions`});assert.equal(n,8);assert.equal(report.clientGate,true);assert.equal(report.traceReconciliation,'pending');}
  finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
