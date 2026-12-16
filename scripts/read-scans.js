// Offline OCR baseline. No network, manifest answers or provider keys.
import {execFileSync} from "node:child_process";
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import catalog from "../fixtures/v1/catalog.json" with {type:"json"};
const dir="fixtures/v1/";
const run=(tool,args,input)=>execFileSync(tool,args,{input,env:{...process.env,OMP_THREAD_LIMIT:"1"},maxBuffer:12000000});
for(const {id,sha256,rotation} of catalog){
 if(process.argv.includes("--development") && Number(id.slice(3))>12)continue;
 const path=dir+"pdf/"+id+".pdf";
 if(createHash("sha256").update(readFileSync(path)).digest("hex")!==sha256)throw Error("Unexpected source");
 const ppm=run(process.env.PDFTOPPM || "pdftoppm",["-r","144","-singlefile",path]);
 const preview=run("convert",["ppm:-","-resize","920x1160>","-quality","82","jpeg:-"],ppm);
 writeFileSync(dir+"preview/"+id+".jpg",preview);
 const clean=run("convert",["ppm:-","-rotate",String(-rotation),"png:-"],ppm);
 const lines=run("tesseract",["stdin","stdout","-l","eng","--psm","6","tsv"],clean).toString().trim().split("\n").slice(1);
 const sizes=lines[0].split("\t");
 const width=Number(sizes[8]),height=Number(sizes[9]);
 const rotate=(x,y)=>rotation===90?[1-y,x]:rotation===180?[1-x,1-y]:rotation===270?[y,1-x]:[x,y];
 const elements=[];
 let words=[];
 function flush(){
   if(!words.length)return;
   const left=Math.min(...words.map(w=>w.x)),right=Math.max(...words.map(w=>w.right));
   const top=Math.min(...words.map(w=>w.y)),bottom=Math.max(...words.map(w=>w.bottom));
   const bbox=[[left,top],[right,top],[right,bottom],[left,bottom]].flatMap(([x,y])=>rotate(x/width,y/height)).map(n=>Number(n.toFixed(6)));
   elements.push({id:"Text-"+elements.length,page:1,category:"Text",content:words.map(w=>w.text).join(" "),bbox});
   words=[];
 }
 for(const line of lines){
   const [level,,,,,,left,top,w,h,,text]=line.split("\t");
   if(level==="4")flush();
   if(level==="5"&&text?.trim())words.push({x:+left,y:+top,right:+left+ +w,bottom:+top+ +h,text});
 }
 flush();
 writeFileSync(dir+"ocr/"+id+".json",JSON.stringify({sha256,elements})+"\n");
}
