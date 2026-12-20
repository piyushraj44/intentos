## Live Studio follow-up (supersedes earlier Ollama availability notes)

Windows Ollama 0.40.24, qwen3.5:4b d8b0f5e9760c, 4096 context, GPU. Initial cold request fell back after 90 seconds. Warm-up reported 133.7 seconds load time. Windows deadline increased to 240 seconds, cold path not reverified. Fixed missing catalogue row and title crossing sentences. After warm-up a real Chrome journey passed via node --import tsx apps/studio/scripts/live-studio.ts with Studio running. Juniper Bakery preserved both INR prices and the purple exclusion in the brief. Shortlist and removal worked offline. One call, 315 input tokens, 310 output, 30.551 seconds model, 35.453 seconds total. Unrequested filtering and dynamic pricing suggestions remained pending. One demo, no 4B accuracy benchmark. Refresh the Studio page after starting Ollama.

# Intent translation benchmark

## Frozen diagnostic v1

A separate evaluation agent authored 210 natural requests without inspecting the classifier, examples or glossary first. The agent had read the task and CODEX_FIRST.md, so concepts can overlap. The original texts and labels were frozen together before scoring and withheld from the implementers during this pass. These are synthetic, single-annotator cases. No customer conversations, independently adjudicated labels, user satisfaction scores or claims of general accuracy. Once reviewed, use new sealed data for further model selection.

The LF-normalized SHA-256 of eval/frozen.txt is 1b5837b370ef3589495a9bb19ebee7f19947fba462b9568145faeb69b027a1d7. The runner refuses edits. There are 133 English, 41 romanized Hindi/Hinglish and 36 Bengali requests. Of 210 requests, 160 have a total of 168 requested concepts. The remaining 50 expect abstention, including questions, dubious diagnoses, exclusions and nontechnical statements. No case-insensitive exact prompt duplicates were found in research/phrases.txt. For 132 of 168 gold concepts none of their aliases exactly matched a training label ignoring case. This does not establish absence from pretraining.

## Results on Windows CPU

| Arm | Matched / returned | Precision | Recall | Unmatched | Hit@1 | Hit@3 | Correct abstentions / 50 | Exact sets / 210 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Original offline terms | 23/39 | 59.0% | 13.7% | 16 | 11.9% | 12.5% | 48 | 64 |
| Same with learned features removed | 10/12 | 83.3% | 6.0% | 2 | 4.4% | 4.4% | 49 | 56 |
| Lexical candidates | 10/75 | 13.3% | 6.0% | 65 | 5.0% | 5.0% | 39 | 45 |
| E5-small multilingual candidates | 28/623 | 4.5% | 16.7% | 595 | 14.4% | 16.3% | 0 | 2 |
| MiniLM multilingual candidates | 22/621 | 3.5% | 13.1% | 599 | 9.4% | 13.1% | 0 | 1 |
| Offline hybrid translate | 23/42 | 54.8% | 13.7% | 19 | 11.9% | 12.5% | 47 | 63 |

The hybrid produced more unmatched proposals with unchanged recall. Recall by language was 19.1% English, 6.3% Hinglish and 0% Bengali. Only 47 of its 174 abstentions were warranted by these labels. A translated UI alone cannot solve this. The dense arms return three candidates even on empty-gold requests. Their errors show the downside of directly promoting retrieval hits. Neither retrieval model is validated as a standalone translator.

The runner scores short English labels after stripping punctuation, spaces and case. Each semicolon separates required concepts and slashes separate accepted aliases. A dash requests no inference. Distinct normalized outputs count once. Precision and recall are micro-averaged. Hits count any accepted concept in the first k outputs on positive cases only. Exact sets include true negatives. Unmatched outputs are a proxy for incorrect inferences, since plausible alternative labels can be missing. The baseline excludes optional suggestions. Rules retain exact recognition, regexes, fallback and exclusions. The hybrid uses the real offline translator with no model mappings. Candidate arms score up to three suggestions and ignore duplicate spelling after normalization. These are distinct operating points. See [BEIR](https://arxiv.org/abs/2104.08663) for cross-domain sparse and dense comparisons and [MTEB](https://arxiv.org/abs/2210.07316) for why one retrieval ranking cannot establish multilingual task performance.

See eval/*.json for per-language and per-domain results, timing and process memory. Node timings exclude module loading. RSS is the largest post-call sample of the shared Node process including loaded dependencies, without process isolation. Dense CPU runs took 2.48 s E5 and 2.19 s MiniLM for all 210 including Python startup with the document index precomputed. Query batches alone took 0.596 s and 0.470 s. No per-query tail or RSS measurements for dense models. All rows above made zero generative model calls. No encoder token count was captured. These are translation metrics only. The generated artifact, time to satisfaction, operational costs and environmental impact require a separate paired workflow and user review. Preserve the historical 10/15 warm result versus 12/15 baseline in CODEX_FIRST.md.

## Real Qwen CPU probe

The full set ran through Qwen/Qwen3-0.6B via local Transformers, greedy, thinking disabled, 45 new tokens maximum. 210 calls consumed 14,224 input and 2,382 output tokens. Median generation including prompt preparation was 2.73 s, p95 6.95 s, peak sampled process RSS 2,763 MiB. Concurrent tests and downloads could affect timing. This was a separate term-array probe without Ollama schema constraints or Studio overhead.

| Parsing | Valid responses | Matched / returned | Precision | Recall | Hit@3 | Correct abstentions / 50 |
|---|---:|---:|---:|---:|---:|---:|
| Original strict JSON | 0 | 0/0 | undefined | 0% | 0% | 0 |
| Post hoc whole JSON fence handling | 207 | 18/247 | 7.3% | 10.7% | 9.4% | 29 |

All outputs used Markdown fences. Both rows score the same saved generations. The second parse was introduced after seeing that format and requires independent replication. Invalid results get no credit. See eval/model.json, eval/model-envelope.json and eval/model.jsonl. Do not deploy this small probe as a default. Studio's Ollama model with dense hints still needs end-to-end testing.

## Repeat from repository root

After npm ci, run `node --import tsx eval/run.mjs`. Add `--dense` with INTENTOS_EMBED_DIR set and both prepared ONNX indexes available per the retrieval instructions. Baseline and rules use the archived original files in eval/baseline. The eval directory is test-only. Do not index, train on or send its contents to external providers.

For the optional model-only CPU probe install torch, transformers, safetensors and psutil in an isolated environment. Supply cached Qwen/Qwen3-0.6B files or set INTENTOS_QWEN_DIR to a local copy. Run `python eval/model.py --sample` then `node --import tsx eval/run.mjs --sample` for a preselected every-thirteenth slice. For the complete set omit --sample from Python and use --model on Node. The script runs greedy decoding with thinking disabled, records actual token lengths and rejects malformed JSON without crediting abstention. The small model is a separate probe from the Studio Ollama model. No production Qwen result is claimed.
