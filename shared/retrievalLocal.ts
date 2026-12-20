import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { retrieve, type Reference } from "./retrieval.js";

let busy=false;
async function dense(text:string):Promise<Reference[]>{
  const script=fileURLToPath(new URL("../scripts/retrieval_dense.py",import.meta.url));
  return new Promise(resolve=>{
    const child=execFile("python",["-I",script,"-"],{timeout:8000,windowsHide:true,maxBuffer:65536},
      (err,out)=>{
        if(err) return resolve([]);
        try{resolve(JSON.parse(out)[0]);}catch{resolve([]);}
      });
    child.stdin?.on("error",()=>resolve([]));
    child.stdin?.end(JSON.stringify([text.slice(0,4000)]));
  });
}

// Restrict CPU use to one inference at a time. Stale/missing assets retain lexical lookup.
export async function retrieveLocal(text:string,limit=5):Promise<Reference[]>{
  const lexical=retrieve(text,10);
  const k=Math.max(0,Math.min(limit,10));
  if(!process.env.INTENTOS_EMBED_DIR || busy || !text.trim())return lexical.slice(0,k);
  busy=true;
  try{
    const semantic=await dense(text);
    if(!semantic.length){
      console.warn("Local embeddings unavailable. Using lexical retrieval.");
      return lexical.slice(0,k);
    }
    return fuse(lexical,semantic).slice(0,k);
  } finally{ busy=false; }
}

export function fuse(...lists:Reference[][]):Reference[]{
  const results=new Map<string,Reference>();
  for(const list of lists){
    list.forEach((row,i)=>{
      const score=(results.get(row.name+"|"+row.source)?.score??0)+1/(61+i);
      results.set(row.name+"|"+row.source,{...row,score});
    });
  }
  return [...results.values()].sort((a,b)=>b.score-a.score);
}

