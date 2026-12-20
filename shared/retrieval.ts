import rows from "./retrievalData.json";

export interface Reference { name:string; domain:string; source:string; score:number }
const stop = new Set("of the in to a an for on it my and as or be is not how using with use make when from should that at do by can i we want page text user data app".split(" "));
const tokens = (s:string) => s.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
const postings = new Map<string,number[]>();
const docs = rows.map(([name="",domain="",source=""],i)=>{
  const title = tokens(name);
  const words = new Set(title.filter(w=>!stop.has(w) && w.length>1));
  for(const word of words){
    if(!postings.has(word)) postings.set(word,[]);
    postings.get(word)!.push(i);
  }
  return {name,domain,source,phrase:" "+title.join(" ")+" ",size:words.size};
});

// Search results are documentation pointers only. Ranking is not a probability.
export function retrieve(text:string,limit=5):Reference[]{
  const query=tokens(text.slice(0,4000));
  const phrase=" "+query.join(" ")+" ";
  const scores=new Map<number,number>();
  for(const q of new Set(query)){
    const indices=postings.get(q);
    if(!indices)continue;
    const idf=Math.log(1+docs.length/indices.length);
    for(const i of indices) scores.set(i,(scores.get(i)??0)+idf);
  }
  return [...scores].flatMap(([i,s])=>{
    const {name,domain,source,phrase:title,size}=docs[i]!;
    const exact=phrase.includes(title);
    if(!exact && s <= Math.log(1+docs.length)) return [];
    return [{name,domain,source,score:s/(0.5+size*0.5)+(exact?10+size:0)}];
  }).sort((a,b)=>b.score-a.score).slice(0,Math.max(0,Math.min(20,limit)));
}

