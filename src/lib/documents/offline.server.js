// Deterministic local baseline over actual, precomputed Tesseract lines.
// This is an offline substitute for testing the V2 contract, never a Pulse result.
import { fields,labels } from "./fields.js";
import { verifyFile } from "./pulse.server.js";
export function candidates(elements,key){
  const prefix=labels[key].toLowerCase()+" ";
  return elements.filter(e=>e.content.toLowerCase().startsWith(prefix)).map(e=>{
    const raw=e.content.slice(prefix.length).trim();
    const value=key.endsWith("Amount")?raw.match(/^\$?(\d+\.\d{2})(?:\s|$)/)?.[1]:raw;
    return {id:e.id,value:value && value!=="Not stated"?value:null};
  });
}
export function offlineClient(ocr) {
  return {
    async parse(bytes,meta){
      await verifyFile(bytes,meta);
      if(ocr.sha256!==meta.sha256)throw Error("OCR source mismatch");
      return "offline-parse-"+meta.sha256;
    },
    async extract(id){ return id.replace("offline-parse","offline-extract") },
    async status(){ return "completed"; },
    async results(parseId,extractId){
      const enriched={};
      for(const key of fields){
        const lines=candidates(ocr.elements,key);
        const value=lines.length===1?lines[0].value:null;
        enriched[key]={value,citation:value?[{element_id:lines[0].id}]:[]};
      }
      return {parse:{parse_id:parseId,elements:ocr.elements},extract:{extract_id:extractId,extraction:{enriched}}};
    },
  };
}
