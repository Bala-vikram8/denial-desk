import {fileURLToPath} from 'node:url';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {openStore,NOTICE} from './engine.mjs';
const port=Number(process.env.PORT||4178);const host='127.0.0.1';const store=openStore(process.env.DB_PATH||fileURLToPath(new URL('./demo.sqlite',import.meta.url)));
const page=readFileSync(new URL('./index.html',import.meta.url));
const server=createServer(async(req,res)=>{
 const send=(status,obj)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(obj));};
 if(req.headers.host!==`${host}:${port}`){send(403,{error:'Loopback host required'});return;}
 try{
 if(req.method==='GET'&&req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'"});res.end(page);return;}
 if(req.method==='GET'&&req.url==='/state'){send(200,{state:store.view(),notice:NOTICE});return;}
 if(req.method==='POST'&&req.url==='/command'){
 if(req.headers.origin!==`http://${host}:${port}`||!req.headers['content-type']?.startsWith('application/json')){send(403,{error:'Local same origin JSON required'});return;}
 let body='';for await(const chunk of req){body+=chunk;if(body.length>20000){send(413,{error:'Too large'});return;}}
 const {action,role,value}=JSON.parse(body);send(200,store.command(action,role,value));return;
 }
 send(404,{error:'Not found'});
 }catch(e){send(400,{error:e.message});}
});server.listen(port,host,()=>console.log(`DenialDesk synthetic demo: http://${host}:${port}`));
