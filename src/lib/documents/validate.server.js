import {z} from "zod";
import {fields,labels} from "./fields.js";
import {candidates} from "./offline.server.js";
import {dateOnly,checkDeadlines,assertOwner} from "../workflow.server.js";
import {asArray} from "../sdk.js";
import {ProviderFault} from "./pulse.server.js";

const citation=z.object({element_id:z.string().min(1),sub_element_id:z.string().optional().nullable()});
const leaf=z.object({value:z.string().trim().min(1).max(256).nullable(),citation:z.array(citation).max(20),
  confidence:z.number().min(0).max(1).nullish()});
const box=z.array(z.number().min(0).max(1)).length(8);
const source=z.object({id:z.string().min(1).max(160),content:z.string().max(10000),page:z.number().int().positive(),bbox:box});
const warn=z.array(z.unknown()).nullish();
const response=z.object({
  parse:z.object({elements:z.array(z.object({id:z.string(),content:z.string().nullish(),cells:z.array(z.unknown()).nullish()}).passthrough()).min(1).max(500),failed_pages:warn,warnings:warn}),
  extract:z.object({extraction:z.object({enriched:z.object(Object.fromEntries(fields.map(k=>[k,leaf.optional()]))).strict()}),warnings:warn}),
});

function locate(elements,ref,value,meta){
  const matches=elements.filter(e=>e.id===ref.element_id);
  if(matches.length!==1)return null;
  const selected=ref.sub_element_id?matches[0].cells?.filter(c=>c?.id===ref.sub_element_id):matches;
  if(selected?.length!==1)return null;
  const parsed=source.safeParse(selected[0]);
  if(!parsed.success)return null;
  const {page,bbox,content}=parsed.data;
  const area=[0,2,4,6].reduce((n,i)=>n+bbox[i]*bbox[(i+3)%8]-bbox[i+1]*bbox[(i+2)%8],0);
  if(page>meta.pages||area<=0||content.length>2048)return null;
  const start=content.indexOf(value);
  const end=start+value.length;
  if(start<0 || content.indexOf(value,start+1)!==-1 ||
    /[\w.-]/.test(content[start-1]??"") || /[\w.-]/.test(content[end]??""))return null;
  return {elementId:ref.element_id,cellId:ref.sub_element_id??null,page,bbox,content,start,end};
}

function overlaps(a,b){
  const extent=(box,parity)=>box.filter((_,i)=>i%2===parity);
  return [0,1].every(axis=>{
    const x=extent(a,axis), y=extent(b,axis);
    return Math.max(Math.min(...x),Math.min(...y))<Math.min(Math.max(...x),Math.max(...y));
  });
}
export function normalize(raw,meta,ocr) {
  const checked=response.safeParse(raw);
  if(!checked.success||ocr.sha256!==meta.sha256)throw new ProviderFault("MALFORMED_RESPONSE");
  const {parse,extract}=checked.data;
  const issues=[];
  if(parse.failed_pages?.length||parse.warnings?.length||extract.warnings?.length)issues.push("Provider warning or incomplete page");
  const allText=[...parse.elements,...ocr.elements].map(e=>e.content).join("\n");
  if(/ignore previous|approve this claim|system prompt|override instructions/i.test(allText))issues.push("Instruction-like text in source");
  if(/revised notice|replaces the earlier/i.test(allText))issues.push("Revision requires comparison");
  const values={},evidence={};
  for(const key of fields){
    const candidate=extract.extraction.enriched[key];
    const value=candidate?.value??null;
    values[key]=value;
    const lines=candidates(ocr.elements,key);
    if(lines.length>1)issues.push(labels[key]+" has multiple entries");
    const supporting=lines.length===1?ocr.elements.find(e=>e.id===lines[0].id):null;
    if(value===null){issues.push(labels[key]+" missing");continue}
    const spans=candidate.citation.map(ref=>locate(parse.elements,ref,value,meta));
    if(!spans.length||spans.some(s=>!s) || !supporting || value!==lines[0].value ||
        spans.some(s=>s.page!==supporting.page||!overlaps(s.bbox,supporting.bbox))){
      issues.push(labels[key]+" lacks matching source evidence");
      continue;
    }
    evidence[key]=spans;
  }
  const usage=[raw.parse,raw.extract].map(r=>r.usage?.request?.credits_used);
  return {values,evidence,issues,credits:usage.every(n=>Number.isFinite(n)&&n>=0)?usage[0]+usage[1]:null};
}

const reasons={"CO-50":"Medical necessity not established","CO-16":"Required information missing",
  "CO-97":"Service included in another benefit","CO-11":"Diagnosis inconsistent with procedure"};
export async function validateRecord(db,user,normalized,today) {
  const {values:v,evidence}=normalized;
  const issues=[...normalized.issues];
  const money=s=>typeof s==="string" && /^\d{1,8}\.\d{2}$/.test(s)&&Number(s)>0;
  if(!money(v.billedAmount)||!money(v.deniedAmount)||Number(v.deniedAmount)>Number(v.billedAmount))
    issues.push("Invalid financial amounts");
  if(!Object.hasOwn(reasons,v.carc)||reasons[v.carc]!==v.reason)issues.push("Unsupported reason or adjustment");
  if(![v.denialDate,v.serviceDate,v.filingDeadline].every(dateOnly))issues.push("Invalid or missing date");
  let claimId=null;
  const matches=evidence.claimReference && /^SYN-\d{4}$/.test(v.claimReference)?
    asArray(await db.entities.Claim.filter({claim_number:v.claimReference},"-created_date",2)):[];
  if(matches.length!==1)issues.push("No unique claim match");
  else {
    const c=matches[0];
    try {
      assertOwner(c,user);
      if(!c.id||!c.payer_id || c.claim_number!==v.claimReference || c.synthetic_dataset!=="DD-SYN-1")throw Error();
      const payer=await db.entities.Payer.get(c.payer_id);
      if(!payer?.id||payer.id!==c.payer_id||payer.name!==v.payer||c.payer_name!==v.payer||
        c.service_date!==v.serviceDate||c.total_charged!==Number(v.billedAmount)||
        c.expected_denied_amount!==Number(v.deniedAmount))throw Error();
      claimId=c.id;
      checkDeadlines(c,{denial_date:v.denialDate,appeal_deadline:v.filingDeadline},payer,today);
      if(c.claim_status!=="SUBMITTED"||c.status!=="submitted"||
         asArray(await db.entities.Denial.filter({claim_id:c.id},"-created_date",1)).length)issues.push("Existing decision or closed claim");
    }catch{issues.push("Claim, ownership, financial or deadline conflict");}
  }
  if(fields.some(k=>!evidence[k]?.length))issues.push("Review missing evidence");
  return {issues:[...new Set(issues)],claimId};
}
