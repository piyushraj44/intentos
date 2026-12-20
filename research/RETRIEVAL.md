# Local retrieval decision

Treat every retrieved label as a hypothesis. A negated term can still be a relevant documentation pointer. Neither lexical nor dense retrieval establishes intent. Use model reasoning with original spans and user review. No automatic code execution, external fetching, or new permissions follow from rank. A weak single-word partial match previously retrieved “Soft navigation” for a request about soft and loud notes. Non-exact matches now require evidence exceeding one token's maximum IDF.

## Sources and update policy

The bundled index has 1,931 title/domain/source records including duplicates across domains. It combines 1,101 existing [MDN, CNCF and Godot titles](SOURCES.md), 43 project entries, and the following citation metadata. No upstream definitions or page instructions were copied. Labels may be ambiguous, stale or tutorial titles. Preserve attribution, and review upstream terms separately before copying prose.

- 211 [Blender Manual](https://docs.blender.org/manual/en/latest/glossary/index.html) titles from Blender contributors, CC BY-SA 4.0.
- 197 [scikit-learn glossary](https://scikit-learn.org/stable/glossary.html) titles from scikit-learn developers, BSD-3-Clause.
- 134 [PostgreSQL glossary](https://www.postgresql.org/docs/current/glossary.html) titles from PostgreSQL Global Development Group, [PostgreSQL License](https://www.postgresql.org/about/licence/).
- 101 [WCAG 2.2](https://www.w3.org/TR/WCAG22/) anchors from W3C, see linked document copyright.
- 144 [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/) titles by OWASP contributors, [CC BY-SA 4.0](https://github.com/OWASP/CheatSheetSeries/blob/master/LICENSE.md).

Refresh only by explicit maintainer action with Python requests and beautifulsoup4 via `python scripts/retrieval_index.py`. Review the JSON diff for bad links, instructions and incorrect labels before shipping. Rerun embedding preparation after index changes. Audio, presentation design, typography, local-language aliases and mobile still need dedicated sources.

## Local candidate comparison

Run `node --import tsx scripts/retrieval_test.mjs` on Node 24 with SQLite. Warm Windows trial of 100 repeats of 12 queries including technical titles and paraphrases, single process, no index-build timing. Both [SQLite FTS5 BM25](https://www.sqlite.org/fts5.html) with OR queries and in-memory postings with inverse-frequency weighting retrieved 5/12 targets at three. Timings were 194 ms vs 6.25 ms for 1,200 lookups. A small shared index avoids separate SQLite builds on Worker and browser. This says little about larger collections.

CPU ONNX probes via `python scripts/retrieval_probe.py` used a different set of 12 multilingual developer questions, not the held-out evaluation. Both [E5 small](https://huggingface.co/intfloat/multilingual-e5-small) (MIT) and [MiniLM multilingual paraphrase](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2) (Apache-2.0) use [Xenova quantized ONNX exports](https://huggingface.co/Xenova/multilingual-e5-small/tree/main/onnx), about 118 MB each plus 17 MB tokenizer and 3 MB prepared vectors. No API fees. Masked mean pooling, normalized dot product, 128 tokens, E5 query and passage prefixes. Corpus passages pair title with domain or existing project guidance. One batch per model.

|Model|Hit@1|Hit@3|Hit@10|Cold process including hashes|Encode and rank batch|
|---|---:|---:|---:|---:|---:|
|E5|5|5|8|1.944 s|40 ms|
|MiniLM|4|5|7|1.991 s|64 ms|

E5 remains an opt-in candidate only. Neither result warrants a default download or a broad multilingual claim. Both missed the two Hinglish targets at three. Optional [reciprocal rank fusion](https://learn.microsoft.com/en-us/azure/search/hybrid-search-ranking) combines ranks without comparing raw scales. It can promote wrong shared matches. Dense ranking always returns neighbors, even when no inference is appropriate. Never present scores as probabilities. Long input can be truncated. Avoid extra cross-encoder latency until disambiguation improves on blinded labels. Cache only public document vectors. One local child at a time, eight-second timeout, fallback to lexical when busy or unavailable.

## Opt-in setup

Use Python 3.12 in a trusted private environment. No model downloads occur during search. The commands below download the default model only. To compare both, repeat the model preparation block with paraphrase-multilingual-MiniLM-L12-v2. The Python script checks pinned SHA-256 values before loading each model and tokenizer. If upstream files change, review them before updating hashes. Keep the asset directory private because it can contain Python libraries.

```powershell
python -m venv .venv-search
.\.venv-search\Scripts\Activate.ps1
python -m pip install numpy==2.5.1 tokenizers==0.21.2 onnxruntime==1.24.4
$env:INTENTOS_EMBED_DIR = "$env:LOCALAPPDATA\IntentOS-search"
New-Item -Type Directory -Force $env:INTENTOS_EMBED_DIR
$env:INTENTOS_EMBED_MODEL = 'multilingual-e5-small'
foreach ($file in @('tokenizer.json','onnx/model_quantized.onnx')) {
  curl.exe -fsSL "https://huggingface.co/Xenova/$env:INTENTOS_EMBED_MODEL/resolve/main/$file" -o "$env:INTENTOS_EMBED_DIR\$env:INTENTOS_EMBED_MODEL-$(Split-Path $file -Leaf)"
}
python scripts/retrieval_dense.py --prepare
npm start
```

Unset INTENTOS_EMBED_DIR to return to local lexical lookup alone. No embedding service runs on the Worker.
