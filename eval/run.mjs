import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {terms} from './baseline/advisor.ts'
import {model} from './baseline/terms.generated.ts'

const read = name => readFileSync(new URL(name, import.meta.url),'utf8').replaceAll('\r','')
const data = read('frozen.txt')
const sha256 = createHash('sha256').update(data).digest('hex')
assert.equal(sha256,'1b5837b370ef3589495a9bb19ebee7f19947fba462b9568145faeb69b027a1d7')
const key = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
let domain
const rows = []
for (const line of data.trim().split('\n')) {
  if(line.startsWith('#')) {domain=line.slice(1); continue}
  const [language, label, text] = line.split('|')
  assert(text && domain)
  rows.push({domain,language,text,gold:label==='-'?[]:label.split(';').map(g=>g.split('/').map(key))})
}
assert.equal(new Set(rows.map(r=>r.text)).size,210)
assert.equal(rows.length,210)
function score(results) {
  let expected=0, predicted=0, tp=0, hit1=0, hit3=0, exact=0, empty=0, abstain=0, correct=0, invalid=0
  let input=0, output=0, rss=0
  const times=[]
  for(const {i,terms,ms,input:n,output:m,rss:bytes} of results){
    const {gold}=rows[i]
    expected+=gold.length
    if(!gold.length) empty++
    if(ms!=null) times.push(ms)
    rss=Math.max(rss,bytes??0)
    input+=n??0; output+=m??0
    if(terms===null){invalid++;continue}
    const guesses=[...new Set(terms.map(key))]
    predicted+=guesses.length
    if(!guesses.length){abstain++; if(!gold.length) correct++}
    const rank=gold.map(group=>guesses.findIndex(t=>group.includes(t))).filter(r=>r>=0)
    tp+=rank.length
    if(rank.includes(0))hit1++
    if(rank.some(r=>r<3))hit3++
    if(rank.length===gold.length && rank.length===guesses.length)exact++
  }
  times.sort((a,b)=>a-b)
  const div=(a,b)=> b ? +(a/b).toFixed(4):null
  const count=results.length
  return {count, expected,predicted,tp,fp:predicted-tp,precision:div(tp,predicted),recall:div(tp,expected),
    top1:div(hit1,count-empty),top3:div(hit3,count-empty),exact,empty,abstain,correct,invalid,
    abstainRecall:div(correct,empty),abstainPrecision:div(correct,abstain),
    p50ms:times[Math.floor(times.length*.50)],p95ms:times[Math.floor(times.length*.95)],
    sampledRSSMiB: rss?div(rss,1048576):null,input,output}
}
function report(name,results,meta={}){
  const slices={}
  for(const field of ['language','domain']){
    for(const group of new Set(rows.map(r=>r[field]))) slices[group]=score(results.filter(r=>rows[r.i][field]===group))
  }
  const all=score(results)
  console.log(name,JSON.stringify(all))
  writeFileSync(new URL(name+'.json',import.meta.url), JSON.stringify({sha256,meta,all,slices},null,2)+'\n')
}
function run(name,predict){
  report(name,rows.map(({text},i)=>{
    const start=performance.now()
    const terms=predict(text)
    return {i,terms,ms:performance.now()-start,rss:process.memoryUsage.rss()}
  }))
}
const args=process.argv.slice(2)
const baseline=text=>terms(text).filter(h=>h.reason!=='option').map(h=>h.name)
run('baseline',baseline)
const saved=model.features
model.features={}
run('rules',baseline)
model.features=saved
if(args.includes('--dense')){
  for(const model of ['multilingual-e5-small','paraphrase-multilingual-MiniLM-L12-v2']){
    const start=performance.now()
    const predictions=JSON.parse(execFileSync('python',['scripts/retrieval_dense.py','-'],{
      input:JSON.stringify(rows.map(r=>r.text)),encoding:'utf8',env:{...process.env,INTENTOS_EMBED_MODEL:model}}))
    const batchMs=performance.now()-start
    assert.equal(predictions.length,rows.length)
    report(model,predictions.map((list,i)=>({i,terms:list.slice(0,3).map(x=>x.name)})),{batchMs})
  }
}
if(!args.includes('--baseline')){
  const {retrieve}=await import('../shared/retrieval.ts')
  run('lexical',text=>retrieve(text,3).map(h=>h.name))
  const {translate}=await import('../shared/translation.ts')
  run('hybrid',text=>translate(text).map(h=>h.term))
}
for(const name of ['sample','model']) if(args.includes('--'+name)){
  const results=read(name+'.jsonl').trim().split('\n').map(s=>JSON.parse(s))
  assert.deepEqual(results.map(r=>r.i),rows.map((_,i)=>i).filter(i=>name==='model'||i%13===0))
  report(name,results)
  const {jsonEnvelope}=await import("../shared/jsonEnvelope.ts")
  report(name+"-envelope",results.map(r=>{
    try{
      const terms=JSON.parse(jsonEnvelope(r.raw));
      if(Array.isArray(terms)&&terms.every(t=>typeof t==="string"))return {...r,terms};
    }catch{}
    return r;
  }),{postHoc:true})
}
