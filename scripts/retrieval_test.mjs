import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { retrieve } from "../shared/retrieval.ts";
import { fuse } from "../shared/retrievalLocal.ts";
import rows from "../shared/retrievalData.json" with { type: "json" };

const db = new DatabaseSync(":memory:");
db.exec("CREATE VIRTUAL TABLE docs USING fts5(title)");
const insert = db.prepare("INSERT INTO docs(title) VALUES (?)");
for (const [name] of rows) insert.run(name);
const search = db.prepare("SELECT title FROM docs WHERE docs MATCH ? ORDER BY rank LIMIT 3");
const queries = [
  ["Use SQL injection prevention", "SQL Injection Prevention"],
  ["I need a circuit breaker", "Circuit breaker"],
  ["Try audio ducking", "Audio ducking"],
  ["Can you add a Gaussian blur?", "Gaussian Blur"],
  ["Implement rate limiting", "Rate limiting"],
  ["give me depth of field", "Depth of field"],
  ["reduce the gap between soft and loud notes", "Dynamic range compression"],
  ["keep a stash of reusable bullets", "Object pooling"],
  ["discard work if any write fails", "Atomic transaction"],
  ["give me focus blur", "Depth of field"],
  ["खेल खिलाड़ी के हिसाब से कठिन हो", "Adaptive difficulty"],
  ["নেট ছাড়াই চলবে", "Offline-first"],
];
for (const [label,fn] of [
  ["postings", q => retrieve(q,3).map(r=>r.name)],
  ["fts5", q => search.all(q.match(/[\p{L}\p{N}\p{M}]+/gu).map(w=>'"'+w+'"').join(" OR ")).map(r=>r.title)]
]){
  const hits = queries.map(([q,gold])=>fn(q).some(n=>n.toLowerCase()===gold.toLowerCase()));
  const start=performance.now();
  for(let i=0;i<100;i++) for(const [q] of queries) fn(q);
  console.log(label, hits.filter(Boolean).length, "hits@3 of 12",performance.now()-start,"ms for 1200 queries");
}
db.close();
assert.equal(retrieve("SQL injection prevention")[0].domain,"security");
assert.deepEqual(retrieve("reduce the gap between soft and loud notes"),[]);
assert.deepEqual(retrieve("a".repeat(4000)+" SQL injection"),[]);
assert.equal(retrieve("rate limiting",1).length,1);
assert.ok(rows.every(([, ,url])=>url==="research/phrases.txt" || url.startsWith("https://")));
const refs=retrieve("Audio ducking and Color grading");
assert.equal(fuse(refs,refs.slice(1))[0].name, refs[1].name);
