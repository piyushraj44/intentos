# Fine-tune results

We fine-tuned Qwen3-4B with LoRA and compared it with the stock 4B and with Qwen 3.8 27B on Cloudflare Workers AI. Every number on this page was measured on 2026-12-18 and 2026-12-19. Nothing is rounded up.

## Setup

- **Base model.** `mlx-community/Qwen3-4B-Instruct-2507-4bit` (Apache 2.0), run with `mlx-lm` 0.32.2 on an Apple M5 with 16 GB.
- **Method.** LoRA on 16 layers, rank 16, 14.7M trainable parameters (0.37% of the model). Loss on the answer only. Config in `lora.yaml`.
- **Data.** 260 examples written for this project, in `seeds/`. They cover English, Hinglish and Hindi, and 25 to 35% use xQc slang. `build_dataset.ts` checks every example with the same guard the live app uses, and rejects any quote that is not copied exactly from the transcript. 0 were rejected.
- **Splits by request, not by line.** Each request has one to three variants. All variants of a request stay in one split, so the test set holds no near-copies of training examples. The builder fails if a request appears in both.
  - Train: 234 examples from 117 requests.
  - Validation: 26 examples from 13 requests.
  - Test: 36 requests, written by a separate agent that never saw the training files.
- **Checkpoint.** We trained 300 steps and kept step 100, the lowest validation loss. We chose it before running the test set.

| Step | Validation loss |
|---|---|
| 0 | 2.735 |
| 50 | 0.967 |
| 100 | **0.917** |
| 150 | 1.000 |
| 200 | 1.004 |
| 250 | 1.117 |
| 300 | 1.164 |

The loss rises after step 100. The model starts memorising the training set.

## How we scored

`compare.mjs` sends each of the 36 test transcripts through the real `/api/refine` route, with the same guards, retry and fallback as the live app. Only the model behind it changes.

| Metric | Meaning |
|---|---|
| Valid first try | The model's JSON passed the guard on the first call. |
| Fell back | Both attempts failed, so the app showed its safe report. |
| Quotes rejected | "You said" items whose quote was not in the transcript. The guard removes them. |
| Quote recall | Share of the reference "you said" quotes the model also found (word overlap of 50% or more). |
| xQc missed | Of the 14 cases with xQc slang, how often the guard had to add an instruction the model left out. |
| Question agrees | The model asked a question exactly when the reference did. |
| Tokens saved | Raw transcript tokens versus final prompt tokens (cl100k estimate). |

## Results on the 36 test cases

| Metric | Stock Qwen3-4B | Fine-tuned Qwen3-4B | Qwen 3.8 27B (Workers AI) |
|---|---|---|---|
| Valid first try | 88.9% | 88.9% | **100%** |
| Fell back | 8.3% | 8.3% | **0%** |
| Quotes rejected | 0 | 19 | 4 |
| Quote recall | 0.000 | 0.623 | **0.922** |
| xQc missed | 50.0% | 21.4% | **14.3%** |
| Question agrees | 58.3% | 58.3% | 55.6% |
| Tokens saved, all cases | -7.7% | 38.8% | 12.5% |
| Tokens saved, 10 long rambles | 39.8% | 58.3% | 47.9% |
| Prompt length vs reference (median) | 1.11x | 0.62x | 1.04x |
| Mean latency | 9.5 s | **5.8 s** | 15.9 s |
| Cost per refine | Free (local) | Free (local) | About 170 neurons |

## What the numbers mean

- **Stock 4B fails silently.** It writes "you said" items as plain strings instead of objects with a quote. The guard drops them, so the user would see an empty report. That is why its quote recall is 0 and its rejected count is also 0.
- **Fine-tuning fixed the format and the style.** Quote recall went from 0 to 0.62, missed xQc instructions halved, and latency fell because the answers are shorter.
- **The fine-tuned model drops content.** Its prompts are a median 0.62x the reference length, and 15 of 36 are under 60% of it. Most of its extra token saving comes from leaving things out, not from better compression. It also made 19 quotes the guard had to reject.
- **The 27B is the most faithful.** It found 92% of the reference quotes and wrote prompts about the same length as the references.
- **Token savings depend on the input.** Even the reference prompts save only 13.3% across all 36 cases, because a short ask such as "Fix login." gets longer once the missing pieces are listed. On the 10 rambles of 80 tokens or more, the references save 43.8% and the 27B saves 47.9%.
- **Question timing is unsolved.** Every model agreed with the reference on whether to ask only 56 to 58% of the time.
- **Small test set.** 36 cases are enough to see large gaps, not small ones. The stock 4B's first-try rate moved from 77.8% to 88.9% between two runs, after we changed two test cases.

## Observed live

On 2026-12-18 at 23:07 UTC we ran the first xQc sample through the live app on the Local engine, served through a Cloudflare Tunnel.

- It answered in 8.6 s with `fellBack: false`.
- It invented a task, "Build a robot model with a minimal version as a fallback". It read "we want Optimus Prime, not some little toaster robot" literally, when it means "aim for the highest quality".
- The guard still added the missing "do not ask the user to edit code" instruction.

This is one run, not a statistic. It matches the test-set finding that the 4B is less faithful than the 27B.

## Decision

- The live app defaults to **Qwen 3.8 27B on Workers AI**, because it is the most faithful.
- The fine-tuned 4B is available as the **Local** engine. It runs free on a laptop and is served through a Cloudflare Tunnel by `serve.sh`. The app falls back to the cloud model when the laptop is offline.
- Next for the 4B: train on more examples that keep every requirement, and stop at the lowest validation loss again.

## Reproduce

```bash
uv venv -p 3.12 ~/intentos-ft/.venv
uv pip install -p ~/intentos-ft/.venv/bin/python mlx-lm huggingface_hub
~/intentos-ft/.venv/bin/hf download mlx-community/Qwen3-4B-Instruct-2507-4bit --local-dir ~/intentos-ft/models/qwen3-4b-4bit
npx -y tsx finetune/build_dataset.ts
cd finetune && ~/intentos-ft/.venv/bin/mlx_lm.lora --config lora.yaml
```

To score a model, serve it with `mlx_lm.server` on port 8088. Then run `wrangler dev` in `worker/` with `INTENT_ENDPOINT_URL` pointing at the server, and run `node finetune/compare.mjs <label>`. It asks for the Local engine; set `ENGINE=cloud` to score Workers AI instead. Raw results are in `results/`.
