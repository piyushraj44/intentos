import { createHash } from "node:crypto";

export interface ReportCall {
  purpose: string;
  startedAt: string;
  wallMs: number;
  prompt_eval_count: number | null;
  eval_count: number | null;
  done_reason: string | null;
  load_duration_ns: number | null;
}

export interface ReportRun {
  runId: string;
  pairId: string;
  block: string;
  rep: number;
  fixture: string;
  arm: string;
  variant: string | null;
  startedAt: string;
  wallMs: number;
  passed: boolean;
  repairs: number;
  modelCalls: number;
  promptTokens: number | null;
  outputTokens: number | null;
  tokensPartial: boolean;
  modelWallMs: number;
  browserMs: number;
  toolWallMs: number;
  feeInr: number;
  artifactSha256: string | null;
  finalFailures: string[];
  firstAttemptFailures: string[];
  calls: ReportCall[];
  tools: { tool: string; wallMs: number; status: string; total: number | null }[];
  phaseMs: Record<string, number>;
  env: { contaminated: boolean | null; mlxListeningBefore: boolean };
  screenshot: string | null;
}

export interface ReportInput {
  fileName: string;
  doc: {
    label: string;
    status: string;
    startedAt: string;
    finishedAt: string | null;
    totalComputeMs?: number;
    runtime: { ollamaVersion: string | null; model: string; digest: string | null };
    plan: unknown;
    environment: { mlxServer: { listeningAtStart: boolean; requestLogMonitored: boolean }; detector: unknown; energy: { status: string; missing: string } };
    records: ReportRun[];
    summary: unknown;
    experimentB?: unknown;
  };
  shots: Record<string, string>;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const safeJson = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const hash = (s: string) => `'sha256-${createHash("sha256").update(s, "utf8").digest("base64")}'`;

const STYLE = `
:root{color-scheme:light;--bg:#f7f7f5;--surface:#ffffff;--ink:#191919;--ink2:#555555;--line:#d9d9d4;--grid:#ececE8;--s1:#257de0;--s2:#f47230;--s1soft:#d7e7fa;--s2soft:#fde3d6;--hatch:#e6e6e1;--pass:#0a7a28;--fail:#b3261e;--focus:#257de0}
@media (prefers-color-scheme:dark){:root{color-scheme:dark;--bg:#121212;--surface:#191919;--ink:#efefef;--ink2:#a8a8a8;--line:#333333;--grid:#262626;--s1:#338ced;--s2:#e76624;--s1soft:#1c3550;--s2soft:#4a2716;--hatch:#2a2a2a;--pass:#46c26a;--fail:#ff7b72;--focus:#338ced}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:1180px;margin:0 auto;padding:28px 20px 64px}
h1{font-size:1.9rem;line-height:1.15;margin:0 0 .3em;letter-spacing:-.01em}
h2{font-size:1.2rem;margin:2.2em 0 .6em}
h3{font-size:1rem;margin:1.2em 0 .4em}
p{margin:.4em 0}
.muted{color:var(--ink2)}
.small{font-size:.85rem}
.label{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:1px 10px;font-size:.8rem;color:var(--ink2);background:var(--surface)}
.card{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:16px 18px}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px}
.grid3{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}
code,.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.85em;overflow-wrap:anywhere}
.controls{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:10px 0 14px}
select,button,input{font:inherit;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:7px 10px;min-height:40px}
button{cursor:pointer;font-weight:600}
button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
select{max-width:100%}
.lanes{position:relative;margin-top:6px}
.lane{display:grid;grid-template-columns:110px 1fr;gap:12px;align-items:center;margin:10px 0}
.lane-name{font-weight:700;display:flex;align-items:center;gap:8px}
.key{width:12px;height:12px;border-radius:3px;display:inline-block;flex:none}
.key.b{background:var(--s1)}.key.i{background:var(--s2)}
.track{position:relative;height:44px;border-radius:6px;border:1px solid var(--line);overflow:hidden}
.track .span{position:absolute;top:0;bottom:0;left:0;background:repeating-linear-gradient(45deg,var(--hatch) 0 6px,transparent 6px 12px)}
.seg{position:absolute;top:5px;bottom:5px;border-radius:4px;min-width:3px;border:0;padding:0;cursor:default}
.seg{border-right:2px solid transparent;background-clip:padding-box;overflow:hidden;text-align:left}
.seg.b{background-color:var(--s1)}.seg.i{background-color:var(--s2)}
.seg-l{display:block;padding:0 6px;font-size:.75rem;font-weight:600;line-height:34px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.seg.b .seg-l{color:#ffffff}.seg.i .seg-l{color:#191919}.seg.tool .seg-l{color:var(--bg)}
.seg.tool{background-color:var(--ink2)}
.seg.pending{opacity:.18}
.seg.pending .seg-l{visibility:hidden}
.seg:focus-visible{outline:2px solid var(--ink);outline-offset:1px}
.end{position:absolute;top:0;bottom:0;width:2px;background:var(--ink)}
.playhead{position:absolute;top:-6px;bottom:-6px;width:2px;background:var(--ink);pointer-events:none}
.axis{position:relative;height:28px;margin-left:122px;border-top:1px solid var(--line)}
.tick{position:absolute;top:0;font-size:.75rem;color:var(--ink2);transform:translateX(-50%);padding-top:4px;white-space:nowrap}
.tick::before{content:"";position:absolute;left:50%;top:-5px;height:5px;border-left:1px solid var(--line)}
.counters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:10px}
.ctr h3{margin:0 0 6px;display:flex;align-items:center;gap:8px}
.ctr dl{display:grid;grid-template-columns:auto 1fr;gap:2px 14px;margin:0}
.ctr dt{color:var(--ink2);font-size:.85rem}
.ctr dd{margin:0;font-variant-numeric:tabular-nums;font-weight:600;text-align:right}
.status{font-weight:700}
.pass{color:var(--pass)}.fail{color:var(--fail)}
.reveal[hidden]{display:none}
.reveal{margin-top:14px;border-left:4px solid var(--ink);padding-left:14px}
.tip{position:absolute;z-index:5;pointer-events:none;background:var(--ink);color:var(--bg);font-size:.8rem;border-radius:6px;padding:6px 9px;max-width:280px;line-height:1.35}
.tip[hidden]{display:none}
.legend{display:flex;flex-wrap:wrap;gap:16px;font-size:.85rem;color:var(--ink2);margin-top:6px}
.legend span{display:inline-flex;align-items:center;gap:6px}
.sw{width:18px;height:10px;border-radius:2px;display:inline-block}
.sw.h{background:repeating-linear-gradient(45deg,var(--hatch) 0 3px,var(--surface) 3px 6px);border:1px solid var(--line)}
.sw.t{background:var(--ink2)}
.sw.b{background:var(--s1)}.sw.i{background:var(--s2)}
.mt{margin-top:12px}
.tablewrap{overflow-x:auto;border:1px solid var(--line);border-radius:10px;background:var(--surface)}
table{border-collapse:collapse;width:100%;font-size:.85rem}
td.mono{white-space:nowrap}
td.fails{min-width:260px;max-width:420px}
summary{cursor:pointer;font-weight:600;padding:8px 0}
summary:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin:16px 0 6px}
.tile .v{font-size:1.5rem;font-weight:700;font-variant-numeric:tabular-nums;line-height:1.2}
.tile .k{font-size:.8rem;color:var(--ink2)}
th,td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--grid);vertical-align:top}
th{font-weight:600;color:var(--ink2);white-space:nowrap;position:sticky;top:0;background:var(--surface)}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.unavail{font-weight:700;font-size:1.1rem}
.scenario label{display:block;font-size:.85rem;color:var(--ink2);margin:8px 0 3px}
.scenario input{width:100%}
.shots{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}
.shots figure{margin:0}
.shots img{width:100%;height:220px;object-fit:cover;object-position:top;border:1px solid var(--line);border-radius:6px;background:var(--surface)}
.shots figcaption{font-size:.75rem;color:var(--ink2);overflow-wrap:anywhere}
.warn{border-left:4px solid var(--fail);padding-left:12px}
@media (max-width:640px){main{padding:18px 14px 48px}h1{font-size:1.5rem}.lane{grid-template-columns:1fr;gap:4px}.axis{margin-left:0}.counters{grid-template-columns:1fr}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
`;

const SCRIPT = `
(function(){
"use strict";
var data=JSON.parse(document.getElementById("bench-data").textContent);
var runs=data.records;
var reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
var SPEED=4;
var sel=document.getElementById("pair");
var btn=document.getElementById("play");
var stepBtn=document.getElementById("finish");
var motionNote=document.getElementById("motion-note");
var tip=document.getElementById("tip");
var pairs={};
runs.forEach(function(r){if(r.block==="ablation")return;(pairs[r.pairId]=pairs[r.pairId]||{})[r.arm]=r;});
var ids=Object.keys(pairs).filter(function(k){return pairs[k].baseline&&pairs[k].intentos;});
var forder=[];runs.forEach(function(r){if(forder.indexOf(r.fixture)<0)forder.push(r.fixture);});
ids.sort(function(a,b){var A=pairs[a].baseline,B=pairs[b].baseline;return (A.block===B.block?0:A.block==="warm"?-1:1)||forder.indexOf(A.fixture)-forder.indexOf(B.fixture)||A.rep-B.rep;});
ids.forEach(function(k){var p=pairs[k];var o=document.createElement("option");o.value=k;var both=p.baseline.passed&&p.intentos.passed;o.textContent=p.baseline.block+", "+p.baseline.fixture+", rep "+p.baseline.rep+(both?", both passed":", not comparable");sel.appendChild(o);});
function fmt(n,d){return n===null||n===undefined?"unavailable":Number(n).toLocaleString("en-IN",{minimumFractionDigits:d||0,maximumFractionDigits:d||0});}
function events(r){
  var t0=Date.parse(r.startedAt);var ev=[];
  r.calls.forEach(function(c){var s=Date.parse(c.startedAt)-t0;ev.push({kind:"model",label:c.purpose,start:s,end:s+c.wallMs,pin:c.prompt_eval_count,pout:c.eval_count,done:c.done_reason,load:c.load_duration_ns});});
  var det=r.phaseMs&&r.phaseMs.detector||0;
  if(r.tools&&r.tools.length){var tw=r.tools.reduce(function(n,t){return n+t.wallMs;},0);ev.push({kind:"tool",label:r.tools[0].tool+" ("+r.tools[0].status+")",start:Math.max(0,r.wallMs-det),end:Math.max(0,r.wallMs-det)+tw});}
  ev.sort(function(a,b){return a.start-b.start;});
  return ev;
}
var state={t:0,raf:0,playing:false,last:0,max:1,lanes:[]};
function lane(r,el,cls){
  el.innerHTML="";
  var span=document.createElement("div");span.className="span";span.style.width=(100*r.wallMs/state.max)+"%";el.appendChild(span);
  var ev=events(r);
  ev.forEach(function(e,i){var b=document.createElement("button");b.type="button";b.className="seg "+(e.kind==="tool"?"tool":cls)+" pending";b.style.left=(100*e.start/state.max)+"%";b.style.width=(100*(e.end-e.start)/state.max)+"%";
    var txt=e.kind==="model"?("Model call: "+e.label+". "+fmt((e.end-e.start)/1000,1)+" s wall, "+fmt(e.pin)+" prompt tokens, "+fmt(e.pout)+" output tokens, done_reason "+(e.done||"unavailable")+(e.load?(", load "+fmt(e.load/1e6,0)+" ms"):"")):("Tool: "+e.label+". "+fmt((e.end-e.start)/1000,1)+" s wall");
    b.setAttribute("aria-label",txt);b.dataset.tip=txt;
    if((e.end-e.start)/state.max>0.06){var lab=document.createElement("span");lab.className="seg-l";lab.textContent=e.kind==="model"?e.label.replace("build-repair","repair").replace("brief-repair","brief repair"):"detector";b.appendChild(lab);}
    b.addEventListener("mouseenter",show);b.addEventListener("focus",show);b.addEventListener("mouseleave",hide);b.addEventListener("blur",hide);
    el.appendChild(b);e.el=b;});
  var end=document.createElement("div");end.className="end";end.style.left="calc("+(100*r.wallMs/state.max)+"% - 2px)";end.hidden=true;el.appendChild(end);
  var ph=document.createElement("div");ph.className="playhead";el.appendChild(ph);
  return {r:r,ev:ev,end:end,ph:ph};
}
function show(e){var b=e.currentTarget;tip.textContent=b.dataset.tip;tip.hidden=false;var box=b.getBoundingClientRect();var host=document.getElementById("lanes").getBoundingClientRect();var x=Math.min(box.left-host.left,host.width-290);tip.style.left=Math.max(0,x)+"px";tip.style.top=(box.bottom-host.top+6)+"px";}
function hide(){tip.hidden=true;}
function axis(){var ax=document.getElementById("axis");ax.innerHTML="";var s=state.max/1000;var step=s>120?30:s>60?15:s>25?10:5;for(var v=0;v<=s+0.001;v+=step){var t=document.createElement("div");t.className="tick";t.style.left=(100*v/s)+"%";t.textContent=v+" s";ax.appendChild(t);}var u=document.createElement("div");u.className="tick";u.style.left="100%";u.style.transform="translateX(-100%)";u.textContent="";ax.appendChild(u);}
function counters(l,prefix,t){
  var done=l.ev.filter(function(e){return e.kind==="model"&&e.end<=t;});
  var fin=t>=l.r.wallMs;
  document.getElementById(prefix+"-time").textContent=fmt(Math.min(t,l.r.wallMs)/1000,1)+" s";
  document.getElementById(prefix+"-calls").textContent=String(done.length);
  var pin=done.reduce(function(n,e){return e.pin===null?n:n+e.pin;},0),pout=done.reduce(function(n,e){return e.pout===null?n:n+e.pout;},0);
  var partial=done.some(function(e){return e.pin===null||e.pout===null;});
  document.getElementById(prefix+"-pin").textContent=fmt(pin)+(partial?" (partial)":"");
  document.getElementById(prefix+"-pout").textContent=fmt(pout)+(partial?" (partial)":"");
  document.getElementById(prefix+"-fee").textContent="₹0";
  var st=document.getElementById(prefix+"-status");
  if(fin){st.textContent=l.r.passed?"Passed all gates":"Failed: "+(l.r.finalFailures[0]||"see table");st.className="status "+(l.r.passed?"pass":"fail");}else{st.textContent="Running";st.className="status";}
  l.ev.forEach(function(e){e.el.classList.toggle("pending",e.end>t);});
  l.end.hidden=!fin;
  l.ph.style.left=(100*Math.min(t,l.r.wallMs)/state.max)+"%";
  l.ph.hidden=fin;
  return fin;
}
function draw(){
  var a=counters(state.lanes[0],"b",state.t),b=counters(state.lanes[1],"i",state.t);
  var rv=document.getElementById("reveal");
  if(a&&b){rv.hidden=false;var B=state.lanes[0].r,I=state.lanes[1].r;
    var html;
    if(B.passed&&I.passed){var d=I.wallMs-B.wallMs;var pct=B.wallMs>0?100*(B.wallMs-I.wallMs)/B.wallMs:null;
      html="<p><strong>Both arms passed every gate, so this pair is comparable.</strong></p><p>Wall time to a verified artifact: baseline "+fmt(B.wallMs/1000,1)+" s, IntentOS "+fmt(I.wallMs/1000,1)+" s. IntentOS "+(d<=0?"took "+fmt(-d/1000,1)+" s less":"took "+fmt(d/1000,1)+" s more")+(pct===null?"":" ("+fmt(Math.abs(pct),1)+"% "+(pct>=0?"less":"more")+")")+".</p><p>Model calls: "+B.modelCalls+" vs "+I.modelCalls+". Output tokens: "+fmt(B.outputTokens)+" vs "+fmt(I.outputTokens)+". API fee: ₹0 each, saving N/A.</p><p class='small muted'>One pair is a single sample. See the paired table below for the median and range.</p>";}
    else html="<p><strong>Not comparable: at least one arm failed a gate.</strong> No equivalent-outcome claim is made.</p><p>Baseline: "+(B.passed?"passed":"failed ("+esc(B.finalFailures.slice(0,2).join("; "))+")")+", used "+fmt(B.wallMs/1000,1)+" s, "+B.modelCalls+" model calls, "+fmt(B.outputTokens)+" output tokens.</p><p>IntentOS: "+(I.passed?"passed":"failed ("+esc(I.finalFailures.slice(0,2).join("; "))+")")+", used "+fmt(I.wallMs/1000,1)+" s, "+I.modelCalls+" model calls, "+fmt(I.outputTokens)+" output tokens.</p>";
    rv.innerHTML=html;}
  else rv.hidden=true;
  return a&&b;
}
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function tick(now){if(!state.playing)return;var dt=now-state.last;state.last=now;state.t+=dt*SPEED;if(draw()){state.playing=false;btn.textContent="Replay";return;}state.raf=requestAnimationFrame(tick);}
function setPair(k){cancelAnimationFrame(state.raf);var p=pairs[k];state.max=Math.max(p.baseline.wallMs,p.intentos.wallMs)*1.02;axis();state.lanes=[lane(p.baseline,document.getElementById("lane-b"),"b"),lane(p.intentos,document.getElementById("lane-i"),"i")];
  document.getElementById("pair-files").textContent="Runs "+p.baseline.runId+" and "+p.intentos.runId+".";
  if(reduce){state.t=Infinity;state.playing=false;draw();btn.textContent="Replay";motionNote.hidden=false;}else{state.t=0;draw();play();}}
function play(){if(state.t>=Math.max(state.lanes[0].r.wallMs,state.lanes[1].r.wallMs))state.t=0;state.playing=true;state.last=performance.now();btn.textContent="Pause";btn.setAttribute("aria-pressed","false");state.raf=requestAnimationFrame(tick);}
function pause(){state.playing=false;cancelAnimationFrame(state.raf);btn.textContent="Resume";btn.setAttribute("aria-pressed","true");}
btn.addEventListener("click",function(){if(state.playing)pause();else{if(reduce){state.t=Infinity;draw();return;}play();}});
stepBtn.addEventListener("click",function(){pause();state.t=Infinity;draw();btn.textContent="Replay";});
sel.addEventListener("change",function(){setPair(sel.value);});
var comp=ids.filter(function(k){var p=pairs[k];return p.baseline.block==="warm"&&p.baseline.passed&&p.intentos.passed;});
var dv=comp.map(function(k){return pairs[k].intentos.wallMs-pairs[k].baseline.wallMs;}).sort(function(a,b){return a-b;});
var med=dv.length?(dv.length%2?dv[(dv.length-1)/2]:(dv[dv.length/2-1]+dv[dv.length/2])/2):0;
var first=comp.slice().sort(function(a,b){return Math.abs(pairs[a].intentos.wallMs-pairs[a].baseline.wallMs-med)-Math.abs(pairs[b].intentos.wallMs-pairs[b].baseline.wallMs-med);})[0]||ids[0];
if(ids.length){sel.value=first;setPair(first);}else{document.getElementById("replay").innerHTML="<p>No complete pair in this results file.</p>";}
var form=document.getElementById("scenario");
function num(id){var v=document.getElementById(id).value.trim();if(v==="")return null;var n=Number(v);return Number.isFinite(n)&&n>=0?n:NaN;}
function scen(){var w=num("sc-w"),g=num("sc-g"),wue=num("sc-wue");var out=document.getElementById("sc-out");var p=pairs[sel.value];if(!p){out.textContent="";return;}
  if(w===null){out.innerHTML="<p class='muted'>Enter an average power draw to see an illustrative estimate. Nothing is assumed by default.</p>";return;}
  var highW=num("sc-max-w")??w, highG=num("sc-max-g")??g, highL=num("sc-max-l")??wue;
  if([w,g,wue,highW,highG,highL].some(Number.isNaN)||highW<w||highG<g||highL<wue||(highG!==null&&g===null)||(highL!==null&&wue===null)){out.innerHTML="<p class='fail'>Use non-negative factors. Each optional upper bound requires a lower value no greater than it.</p>";return;}
  function range(a,b){return a.toExponential(3)+(a===b?"":" – "+b.toExponential(3));}
  var rows=[["Baseline",p.baseline],["IntentOS",p.intentos]].map(function(x){
    var seconds=x[1].wallMs/1000, low=w*seconds/3600000, high=highW*seconds/3600000;
    return "<tr><td>"+x[0]+"</td><td class='num'>"+fmt(seconds,1)+"</td><td class='num'>"+range(low,high)+"</td><td class='num'>"+(g===null?"not entered":range(low*g,high*highG))+"</td><td class='num'>"+(wue===null?"not entered":range(low*wue,high*highL))+"</td></tr>";
  }).join("");
  out.innerHTML="<p class='small'><strong>Illustrative scenario, computed only from the factors you entered.</strong> It is not a measurement of this machine.</p><div class='tablewrap'><table><thead><tr><th>Arm</th><th class='num'>Wall s (measured)</th><th class='num'>kWh (your W × s / 3,600,000)</th><th class='num'>gCO2e (kWh × your factor)</th><th class='num'>Water L (kWh × your WUE)</th></tr></thead><tbody>"+rows+"</tbody></table></div>";}
form.addEventListener("input",scen);sel.addEventListener("change",scen);scen();
})();
`;

function fmtNum(n: number | null | undefined, d = 0): string {
  return n === null || n === undefined || Number.isNaN(n) ? "undefined" : n.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });
}

interface ArmSum {
  runs: number;
  passes: number;
  failures: number;
  totalWallMs: number;
  totalFeeInr: number;
  wallMsPerPass?: number;
  feeInrPerPass?: number;
  modelCalls: number;
  outputTokens: number;
  outputTokensPartial: boolean;
}
interface SpreadT {
  n: number;
  median: number | null;
  min: number | null;
  max: number | null;
  label: string;
}
interface Diff {
  metric: string;
  comparable: SpreadT;
  allPairs: SpreadT;
  comparablePairs: number;
  totalPairs: number;
  negativeResults: number;
}
interface SummaryT {
  contaminatedRuns: string[];
  blocks: { block: string; baseline: ArmSum; intentos: ArmSum; diffs: Diff[]; fees: { baselineInr: number; intentosInr: number; percent: string }; byFixture: { fixture: string; baseline: ArmSum; intentos: ArmSum }[] }[];
  ablations: { variant: string; runs: number; passes: number; fullPasses: number; diffs: Diff[]; repairsSeen: number; note: string }[];
}

const spreadText = (s: SpreadT, unit: (n: number) => string) => (s.n === 0 ? "no samples" : `${unit(s.median!)} (range ${unit(s.min!)} to ${unit(s.max!)})${s.n === 1 ? ", demo only" : ""}`);
const unitFor = (metric: string) => (metric.startsWith("wallMs") ? (n: number) => `${fmtNum(n / 1000, 1)} s` : (n: number) => fmtNum(n));

function armRow(name: string, a: ArmSum): string {
  return `<tr><td>${esc(name)}</td><td class="num">${a.runs}</td><td class="num">${a.passes}</td><td class="num">${a.failures}</td><td class="num">${fmtNum(a.totalWallMs / 1000, 1)} s</td><td class="num">${a.wallMsPerPass === undefined ? "undefined (0 passes)" : `${fmtNum(a.wallMsPerPass / 1000, 1)} s`}</td><td class="num">${a.modelCalls}</td><td class="num">${fmtNum(a.outputTokens)}${a.outputTokensPartial ? " (partial)" : ""}</td><td class="num">₹${fmtNum(a.totalFeeInr)}</td><td class="num">${a.feeInrPerPass === undefined ? "undefined (0 passes)" : `₹${fmtNum(a.feeInrPerPass)}`}</td></tr>`;
}

function diffRows(diffs: Diff[]): string {
  return diffs
    .map((d) => {
      const u = unitFor(d.metric);
      return `<tr><td>${esc(d.metric)}</td><td class="num">${d.comparablePairs} of ${d.totalPairs}</td><td>${esc(spreadText(d.comparable, u))}</td><td>${esc(spreadText(d.allPairs, u))}</td><td class="num">${d.negativeResults}</td></tr>`;
    })
    .join("");
}

export function renderReport(input: ReportInput): string {
  const { doc } = input;
  const s = doc.summary as SummaryT;
  const recs = doc.records;
  const mainRecs = recs.filter((r) => r.block !== "ablation");
  const dataBlob = {
    records: mainRecs.map((r) => ({
      runId: r.runId,
      pairId: r.pairId,
      block: r.block,
      rep: r.rep,
      fixture: r.fixture,
      arm: r.arm,
      startedAt: r.startedAt,
      wallMs: r.wallMs,
      passed: r.passed,
      modelCalls: r.modelCalls,
      outputTokens: r.outputTokens,
      finalFailures: r.finalFailures,
      calls: r.calls.map((c) => ({ purpose: c.purpose, startedAt: c.startedAt, wallMs: c.wallMs, prompt_eval_count: c.prompt_eval_count, eval_count: c.eval_count, done_reason: c.done_reason, load_duration_ns: c.load_duration_ns })),
      tools: r.tools.map((t) => ({ tool: t.tool, wallMs: t.wallMs, status: t.status })),
      phaseMs: r.phaseMs,
    })),
  };
  const blocks = s.blocks
    .map(
      (b) => `<h3>${b.block === "cold" ? "Cold runs (model unloaded before every arm run)" : "Warm runs (model already loaded)"}</h3>
<div class="tablewrap"><table><thead><tr><th>Arm</th><th class="num">Runs</th><th class="num">Passes</th><th class="num">Failures</th><th class="num">Total wall</th><th class="num">Wall per pass</th><th class="num">Model calls</th><th class="num">Output tokens</th><th class="num">Fee</th><th class="num">Fee per pass</th></tr></thead><tbody>${armRow("Baseline", b.baseline)}${armRow("IntentOS", b.intentos)}</tbody></table></div>
<p class="small muted">Totals include failed runs. Fee saving: ${esc(b.fees.percent)} (₹${fmtNum(b.fees.baselineInr)} and ₹${fmtNum(b.fees.intentosInr)}, both local).</p>
<div class="tablewrap"><table><thead><tr><th>Paired difference</th><th class="num">Comparable pairs</th><th>Median, comparable pairs only</th><th>Median, all pairs (resources consumed)</th><th class="num">Pairs where IntentOS used more</th></tr></thead><tbody>${diffRows(b.diffs)}</tbody></table></div>
<div class="tablewrap mt"><table><thead><tr><th>Fixture</th><th class="num">Baseline passes</th><th class="num">IntentOS passes</th><th class="num">Baseline wall per pass</th><th class="num">IntentOS wall per pass</th></tr></thead><tbody>${b.byFixture
        .map(
          (f) =>
            `<tr><td>${esc(f.fixture)}</td><td class="num">${f.baseline.passes} of ${f.baseline.runs}</td><td class="num">${f.intentos.passes} of ${f.intentos.runs}</td><td class="num">${f.baseline.wallMsPerPass === undefined ? "undefined" : `${fmtNum(f.baseline.wallMsPerPass / 1000, 1)} s`}</td><td class="num">${f.intentos.wallMsPerPass === undefined ? "undefined" : `${fmtNum(f.intentos.wallMsPerPass / 1000, 1)} s`}</td></tr>`,
        )
        .join("")}</tbody></table></div>`,
    )
    .join("");
  const ablations = s.ablations.length
    ? `<div class="tablewrap"><table><thead><tr><th>Toggle (one change)</th><th class="num">Passes</th><th class="num">Full workflow passes</th><th>Wall, toggle minus full (comparable)</th><th>Output tokens, toggle minus full (comparable)</th><th>Note</th></tr></thead><tbody>${s.ablations
        .map((a) => {
          const w = a.diffs.find((d) => d.metric.startsWith("wallMs"))!;
          const o = a.diffs.find((d) => d.metric.startsWith("outputTokens"))!;
          return `<tr><td>${esc(a.variant)}</td><td class="num">${a.passes} of ${a.runs}</td><td class="num">${a.fullPasses} of ${a.runs}</td><td>${esc(spreadText(w.comparable, unitFor("wallMs")))}</td><td>${esc(spreadText(o.comparable, unitFor("x")))}</td><td class="small">${esc(a.note)}</td></tr>`;
        })
        .join("")}</tbody></table></div>`
    : "<p>No ablation runs in this file.</p>";
  const runRows = recs
    .map(
      (r) =>
        `<tr><td class="mono">${esc(r.runId)}</td><td>${esc(r.arm)}${r.variant && r.variant !== "full" ? ` (${esc(r.variant)})` : ""}</td><td class="${r.passed ? "pass" : "fail"}">${r.passed ? "pass" : "fail"}</td><td class="num">${fmtNum(r.wallMs / 1000, 1)}</td><td class="num">${r.modelCalls}</td><td class="num">${r.repairs}</td><td class="num">${fmtNum(r.promptTokens)}${r.tokensPartial ? " (partial)" : ""}</td><td class="num">${fmtNum(r.outputTokens)}</td><td class="num">${fmtNum(r.browserMs / 1000, 1)}</td><td class="num">${fmtNum(r.toolWallMs / 1000, 2)}</td><td class="small fails">${esc((r.passed ? r.firstAttemptFailures.map((f) => `repaired: ${f}`) : r.finalFailures).slice(0, 3).join("; "))}</td><td class="mono small">${r.artifactSha256 ? esc(r.artifactSha256.slice(0, 12)) : "none"}</td><td class="small">${r.env.contaminated === true ? "contaminated" : r.env.contaminated === false ? "clean" : "not monitored"}</td></tr>`,
    )
    .join("");
  const shotList = mainRecs.filter((r) => r.block === "warm" && r.rep === 1 && r.screenshot && input.shots[r.screenshot]);
  const shots = shotList.length
    ? `<div class="shots">${shotList.map((r) => `<figure><img src="${input.shots[r.screenshot!]}" alt="Final artifact at 360 px for ${esc(r.fixture)}, ${esc(r.arm)} arm, after clicking the primary action"><figcaption>${esc(r.fixture)} | ${esc(r.arm)} | ${r.passed ? "pass" : "fail"} | sha256 ${esc((r.artifactSha256 ?? "none").slice(0, 12))}</figcaption></figure>`).join("")}</div>`
    : "<p>No screenshots were embedded.</p>";
  const eb = doc.experimentB as { status: string; file?: string; sha256?: string; arms?: { controls: { wallMs: number; modelRequests: number }; model: { wallMs: number; modelRequests: number; failures: number } }; sameChangedFields?: boolean; sameValues?: boolean; userDecisionTime?: string; note?: string } | undefined;
  const expB =
    eb && eb.status === "referenced" && eb.arms
      ? `<p>From <code>${esc(eb.file!)}</code> (sha256 <code>${esc(eb.sha256!.slice(0, 16))}</code>), run by <code>apps/studio/scripts/challenge-9b.ts</code>. It is one run, so it is a demo. Three edits: headings smaller, more fixture spacing, motion off.</p>
<div class="tablewrap"><table><thead><tr><th>Arm</th><th class="num">Model requests</th><th class="num">Wall</th><th class="num">Fee</th></tr></thead><tbody><tr><td>Real controls</td><td class="num">${eb.arms.controls.modelRequests}</td><td class="num">${fmtNum(eb.arms.controls.wallMs)} ms</td><td class="num">₹0</td></tr><tr><td>Model-mediated edits</td><td class="num">${eb.arms.model.modelRequests}</td><td class="num">${fmtNum(eb.arms.model.wallMs)} ms</td><td class="num">₹0</td></tr></tbody></table></div>
<p class="small">Same changed fields: ${eb.sameChangedFields ? "yes" : "no"}. Same values: ${eb.sameValues ? "yes" : "no (the model chose different step sizes)"}. User decision time: ${esc(eb.userDecisionTime ?? "not measured")}. No extrapolation to the whole creation process.</p>`
      : `<p>${esc(eb?.note ?? "Experiment B was not referenced.")}</p>`;
  const warm = s.blocks.find((b) => b.block === "warm");
  const wd = warm?.diffs.find((d) => d.metric.startsWith("wallMs"));
  const tile = (k: string, v: string, note: string) => `<div class="card tile"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div><div class="small muted">${esc(note)}</div></div>`;
  const tiles = warm && wd
    ? `<div class="tiles">${tile("Warm passes, baseline", `${warm.baseline.passes} of ${warm.baseline.runs}`, "runs that passed all five gates")}${tile("Warm passes, IntentOS", `${warm.intentos.passes} of ${warm.intentos.runs}`, "runs that passed all five gates")}${tile("Wall time per pass", `${fmtNum((warm.baseline.wallMsPerPass ?? NaN) / 1000, 1)} s vs ${fmtNum((warm.intentos.wallMsPerPass ?? NaN) / 1000, 1)} s`, "baseline vs IntentOS, failed runs included")}${tile("Median paired wall difference", wd.comparable.n ? `${wd.comparable.median! > 0 ? "+" : ""}${fmtNum(wd.comparable.median! / 1000, 1)} s` : "no samples", `IntentOS minus baseline, ${wd.comparable.n} comparable pairs, range ${wd.comparable.n ? `${fmtNum(wd.comparable.min! / 1000, 1)} to ${fmtNum(wd.comparable.max! / 1000, 1)} s` : "none"}`)}${tile("API fee", "₹0 vs ₹0", "both local; saving N/A")}</div>`
    : "";
  const env = doc.environment;
  const plan = doc.plan as { coldReps?: number; warmReps?: number; ablationReps?: number; pilotArmRunMs?: number } | null;
  const contaminated = s.contaminatedRuns.length;
  const body = `<main>
<p><span class="label">Generated from ${esc(input.fileName)}</span> <span class="label">${doc.status === "complete" ? "complete run" : "PARTIAL run"}</span></p>
<h1>Where did the resources go?</h1>
<p>${esc(doc.label)}</p>
<p class="muted small">Model ${esc(doc.runtime.model)} (digest ${esc((doc.runtime.digest ?? "unavailable").slice(0, 12))}), Ollama ${esc(doc.runtime.ollamaVersion ?? "unavailable")}. Started ${esc(doc.startedAt)}${doc.totalComputeMs ? `, ${fmtNum(doc.totalComputeMs / 60000, 1)} min of compute` : ""}. ${plan ? `Plan: ${plan.coldReps} cold, ${plan.warmReps} warm and ${plan.ablationReps} ablation repetition(s) per fixture.` : ""} Same seed and temperature 0 in every call, so repetitions mostly measure timing variation.</p>
${tiles}
${contaminated ? `<p class="warn">${contaminated} run(s) were contaminated by requests to the other local model server and are excluded from comparisons.</p>` : ""}

<h2>Replay one pair</h2>
<div class="card" id="replay">
<div class="controls"><label for="pair" class="small muted">Pair</label><select id="pair"></select><button type="button" id="play" aria-pressed="false">Pause</button><button type="button" id="finish">Show final values</button></div>
<p id="motion-note" class="small muted" hidden>Reduced motion is on, so the final values are shown without animation.</p>
<p class="small muted">The pair shown first is the comparable warm pair whose wall-time difference is closest to the median; choose any other pair, including failures, from the list. Replay at ${4}x real time. Each counter changes only when an observed model call finishes. Coloured blocks are model calls placed at their measured start times. The grey block is the detector. The hatched track is the rest of the run's measured wall time (verification gates, browser checks and orchestration), which is not split further. Hover or focus a block for its numbers.</p>
<div class="lanes" id="lanes">
<div class="lane"><div class="lane-name"><span class="key b"></span>Baseline</div><div class="track" id="lane-b"></div></div>
<div class="lane"><div class="lane-name"><span class="key i"></span>IntentOS</div><div class="track" id="lane-i"></div></div>
<div class="axis" id="axis" aria-hidden="true"></div>
<div class="tip" id="tip" role="tooltip" hidden></div>
</div>
<div class="legend"><span><span class="sw b"></span>Baseline model call</span><span><span class="sw i"></span>IntentOS model call</span><span><span class="sw t"></span>Detector (tool)</span><span><span class="sw h"></span>Gates, browser and orchestration</span></div>
<p class="small muted" id="pair-files"></p>
<div class="counters" aria-live="polite">
<div class="card ctr"><h3><span class="key b"></span>Baseline</h3><dl><dt>Elapsed wall time</dt><dd id="b-time"></dd><dt>Model calls finished</dt><dd id="b-calls"></dd><dt>Prompt tokens evaluated</dt><dd id="b-pin"></dd><dt>Output tokens</dt><dd id="b-pout"></dd><dt>API fee</dt><dd id="b-fee"></dd></dl><p id="b-status" class="status"></p></div>
<div class="card ctr"><h3><span class="key i"></span>IntentOS</h3><dl><dt>Elapsed wall time</dt><dd id="i-time"></dd><dt>Model calls finished</dt><dd id="i-calls"></dd><dt>Prompt tokens evaluated</dt><dd id="i-pin"></dd><dt>Output tokens</dt><dd id="i-pout"></dd><dt>API fee</dt><dd id="i-fee"></dd></dl><p id="i-status" class="status"></p></div>
</div>
<div class="reveal" id="reveal" hidden></div>
</div>

<h2>All runs, aggregated</h2>
${blocks}

<h2>Ablations</h2>
<p class="small muted">Each toggle turns off exactly one part of the IntentOS workflow and is paired with the full workflow's warm run for the same fixture and repetition.</p>
${ablations}

<h2>Energy, carbon and water</h2>
<div class="grid3">
<div class="card"><p class="muted small">Energy (kWh)</p><p class="unavail">Unavailable</p><p class="small">Missing: power readings for the runs. No sensor was sampled, and macOS powermetrics needs sudo, so it was not used.</p></div>
<div class="card"><p class="muted small">Operational carbon (gCO2e)</p><p class="unavail">Unavailable</p><p class="small">Missing: measured kWh, and a documented grid intensity for this region and time.</p></div>
<div class="card"><p class="muted small">Cooling water (L)</p><p class="unavail">Unavailable</p><p class="small">Missing: facility IT kWh and a facility WUE. This ran on a laptop, and data-center WUE does not apply to a laptop.</p></div>
</div>
<div class="card scenario mt"><h3>Illustrative scenario</h3><p class="small">This panel is not a measurement. It multiplies the measured wall time of the selected pair by factors you enter, with stated units. State the boundary of your power figure (for example, whole system at the wall, or GPU only).</p>
<div class="grid3" id="scenario">
<div><label for="sc-w">Average power draw, W (your boundary)</label><input id="sc-w" inputmode="decimal" autocomplete="off"></div>
<div><label for="sc-g">Grid intensity, gCO2e per kWh (your source)</label><input id="sc-g" inputmode="decimal" autocomplete="off"></div>
<div><label for="sc-wue">Facility WUE, L per kWh (data-center boundary only)</label><input id="sc-wue" inputmode="decimal" autocomplete="off"></div>
<div><label for="sc-max-w">Optional upper power, W</label><input id="sc-max-w" inputmode="decimal"></div>
<div><label for="sc-max-g">Optional upper grid intensity, gCO2e/kWh</label><input id="sc-max-g" inputmode="decimal"></div>
<div><label for="sc-max-l">Optional upper facility WUE, L/kWh</label><input id="sc-max-l" inputmode="decimal"></div>
<p>Ranges multiply lower and upper assumptions separately. They describe scenarios, not statistical confidence. Both arms use the same power range. Leave cooling blank for local laptops.</p>
</div><div id="sc-out" class="mt"></div></div>

<h2>Every run</h2>
<details><summary>Show all ${recs.length} runs, including every failure</summary>
<div class="tablewrap"><table><thead><tr><th>Run</th><th>Arm</th><th>Result</th><th class="num">Wall s</th><th class="num">Calls</th><th class="num">Repairs</th><th class="num">Prompt tok</th><th class="num">Output tok</th><th class="num">Browser s</th><th class="num">Tool s</th><th>Failures</th><th>Artifact</th><th>Other server</th></tr></thead><tbody>${runRows}</tbody></table></div></details>

<h2>Artifacts (warm repetition 1)</h2>
${shots}

<h2>Experiment B: live edit challenge</h2>
${expB}

<h2>Environment and limits</h2>
<div class="card small">
<p>Second local model server (mlx_lm on port 8088): ${env.mlxServer.listeningAtStart ? "running during the benchmark" : "not running"}; request log ${env.mlxServer.requestLogMonitored ? "monitored for every run" : "not monitored"}. Contaminated runs: ${contaminated}.</p>
<p>This report makes no model calls and no network requests. Every number comes from the results file named at the top.</p>
<p>This compares two workflows on one renderer and one 4B local model. It does not measure unrestricted coding agents, other models or hosted services. Fees are ₹0 for both arms because both ran locally. No hypothetical cloud price is shown.</p>
</div>
</main>
<script type="application/json" id="bench-data">${safeJson(dataBlob)}</script>
<script>${SCRIPT}</script>`;
  const csp = ["default-src 'none'", `script-src ${hash(SCRIPT)}`, `style-src ${hash(STYLE)}`, "img-src data:", "font-src 'none'", "connect-src 'none'", "form-action 'none'", "base-uri 'none'", "frame-src 'none'", "object-src 'none'"].join("; ");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${esc(csp)}">
<meta name="referrer" content="no-referrer">
<title>Where did the resources go? | IntentOS paired benchmark</title>
<style>${STYLE}</style>
</head>
<body>
${body}
</body>
</html>
`;
}
