import { inputSchema } from "./fields.js";

const safeId = value => typeof value==="string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const sleep = ms=>new Promise(resolve=>setTimeout(resolve,ms));
export class ProviderFault extends Error {
  constructor(code){ super(code);this.code=code; }
}
const fail=code=>{throw new ProviderFault(code)};

export async function verifyFile(bytes,meta) {
  if(!(bytes instanceof Uint8Array) || bytes.length<12 || bytes.length>10*1024*1024 ||
    meta.pages!==1 || new TextDecoder().decode(bytes.subarray(0,5))!=="%PDF-" ||
    !new TextDecoder().decode(bytes.subarray(-64)).trimEnd().endsWith("%%EOF"))fail("INVALID_PDF");
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),n=>n.toString(16).padStart(2,"0")).join("");
  if(hash!==meta.sha256)fail("UNRECOGNIZED_DOCUMENT");
}

// The caller checkpoints each successful POST before making any further requests.
// There is no automatic re-POST after a lost response, even on 5xx.
export function pulseClient({apiKey,fetcher=fetch,wait=sleep,timeout=10000}){
  if(!apiKey)fail("AUTH_REQUIRED");
  async function request(endpoint,id,result,body){
    const post=body!==undefined;
    if(!post && !safeId(id))fail("INVALID_JOB_ID");
    const url="https://api.runpulse.com/"+endpoint+(post?"":"/"+id+(result?"/result":""));
    for(let attempt=0;attempt<3;attempt++){
      let response, data;
      try {
        const headers={"x-api-key":apiKey,"Pulse-Version":"2"};
        if(typeof body==="string")headers["Content-Type"]="application/json";
        response=await fetcher(url,{method:post?"POST":"GET",headers,body,signal:AbortSignal.timeout(timeout),redirect:"error"});
        const raw=await response.text();
        if(raw.length>2_000_000)fail("RESPONSE_TOO_LARGE");
        try {data=JSON.parse(raw)} catch {data=null}
      } catch(error){
        if(error instanceof ProviderFault)throw error;
        if(post)fail("AMBIGUOUS_SUBMISSION");
        if(attempt===2)fail("READ_TIMEOUT");
        await wait(500*2**attempt);
        continue;
      }
      const key=endpoint+"_id";
      if(response.ok){
        if(!data||typeof data!=="object"||Array.isArray(data))fail(post?"AMBIGUOUS_SUBMISSION":"MALFORMED_RESPONSE");
        if(post&&!safeId(data[key]))fail("AMBIGUOUS_SUBMISSION");
        if(!post && data[key]!==undefined && data[key]!==id)fail("WRONG_JOB");
        return data;
      }
      if([401,403].includes(response.status))fail("AUTH_FAILED");
      if(response.status===402)fail("BUDGET_BLOCKED");
      if(response.status===410)fail("RESULT_EXPIRED");
      if(post && safeId(data?.[key]))return {[key]:data[key]};
      const limited=response.status===429 || data?.code==="CAPACITY_EXCEEDED";
      const safeRetry=post?data?.retryable===true && !data[key] &&
        ["RATE_LIMIT_EXCEEDED","CAPACITY_EXCEEDED"].includes(data.code):limited || response.status>=500;
      if(attempt<2 && safeRetry){
        const seconds=Number(response.headers.get("Retry-After")??data?.retry_after??0);
        if(!Number.isFinite(seconds)||seconds>5)fail("BACKOFF_REQUIRED");
        await wait(Math.max(500*2**attempt,seconds*1000));
        continue;
      }
      if(limited)fail("RATE_LIMITED");
      if(post && (response.status>=500||response.status===408))fail("AMBIGUOUS_SUBMISSION");
      fail("PROVIDER_REJECTED");
    }
  }
  return {
    async parse(bytes,meta) {
      await verifyFile(bytes,meta);
      const form=new FormData();
      form.set("file",new Blob([bytes],{type:"application/pdf"}),meta.id+".pdf");
      form.set("config",JSON.stringify({model:"ultra-2",storage:{save:false}}));
      form.set("async","true");
      return (await request("parse",null,false,form)).parse_id;
    },
    async extract(parseId){
      if(!safeId(parseId))fail("INVALID_JOB_ID");
      const payload={parse_id:parseId,async:true,config:{input_schema:inputSchema,effort:"low",format:["enriched"]}};
      return (await request("extract",null,false,JSON.stringify(payload))).extract_id;
    },
    async status(endpoint,id){
      if(!["parse","extract"].includes(endpoint))fail("INVALID_ENDPOINT");
      const {status}=await request(endpoint,id,false);
      if(!["queued","processing","completed","failed","expired","canceled"].includes(status))fail("BAD_STATUS");
      return status;
    },
    async results(parseId,extractId){
      // Read only after the dependent Extract completes, even under delete-on-read retention.
      const extract=await request("extract",extractId,true);
      const parse=await request("parse",parseId,true);
      if(parse.parse_id!==parseId||extract.extract_id!==extractId||
        (extract.parse_id && extract.parse_id!==parseId))fail("WRONG_JOB");
      return {parse,extract};
    }
  };
}
