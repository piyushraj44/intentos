# Engine evaluation

Captured on 2026-12-18 with `worker/scripts/eval.mjs` running against `wrangler dev`, which calls the real Workers AI service. Every fixture in `fixtures/` went through `POST /api/refine` once per model. The numbers below are the script's raw output, not rounded. Latency is wall-clock time from the eval script and includes the dev proxy. The neuron figures come from the `usage.neurons` value Workers AI returns.

Because `@cf/qwen/qwen3-30b-a3b-fp8` was deprecated on 2026-11-20 (error 5028), the default model is `@cf/qwen/qwen3.8-27b`. `@cf/google/gemma-4-26b-a4b-it` was run only as a comparison. Both models were called with `json_schema` response format, `chat_template_kwargs.enable_thinking: false`, `max_tokens: 1200` and `temperature: 0.2`.

To reproduce: build `web/dist` (or create the directory), then run `npx wrangler dev` in `worker/`, then `npm run eval` (set `EVAL_URL` if the dev server is not on port 8787). Add `--var INTENT_MODEL:<model>` to `wrangler dev` to use a different model.

## Default: @cf/qwen/qwen3.8-27b

### hinglish-1.txt
- language: hinglish; transcript unchanged: true
- model: workers-ai:@cf/qwen/qwen3.8-27b; attempts: 1; fallback: false
- lexicon: none (total 0)
- said 5, inferred 1, suggested 3, unknowns 3; quotes dropped by guard: 0
- question: What is the expected peak concurrent user load? [Under 100 users / 100 to 1000 users / Over 1000 users]
- tokens: raw 88, refined 47, saved 41 (46.6%), engine in 294, engine out 498, neurons 156.89999389648438
- latency: 11956 ms
- goal: Build a React website for a college fest with Google login and high concurrency support.
  - said: Create a website for a college fest. <- "bhai ek website banani hai college fest ke liye"
  - said: Implement user sign-up functionality. <- "matlab log sign up karenge na"
  - said: Implement login using Google. <- "login google wala chahiye, woh google se login"
  - said: Use React for the frontend. <- "react mein hai shayad, haan react"
  - said: Provide the code. <- "bas code de do"
  - inferred: The system must handle high concurrent traffic without crashing. <- "pichli baar jab sab ek saath aaye the toh site crash ho gayi thi, toh woh nahi hona chahiye"
  - suggested: Implement server-side scaling or load balancing to handle concurrent users.
  - suggested: Use a robust backend database with connection pooling.
  - suggested: Implement rate limiting to prevent abuse.
  - unknown: What is the expected number of concurrent users?
  - unknown: Is a specific backend technology (Node, Python, etc.) required?
  - unknown: What specific content or pages are needed for the college fest?

prompt:

```
Build a React website for a college fest. Implement user sign-up and Google OAuth login. Ensure the architecture supports high concurrency to prevent crashes during peak traffic. Provide the code. Confirm the expected peak concurrent user load and required backend technology.
```

### xqc-1.txt
- language: en; transcript unchanged: true
- model: workers-ai:@cf/qwen/qwen3.8-27b; attempts: 1; fallback: false
- lexicon: swarm x2, git_thing x1, not_sam_altman x1, optimus_prime x1 (total 5)
- said 4, inferred 2, suggested 3, unknowns 2; quotes dropped by guard: 0
- question: What specific codebase or project should be executed? [Current directory project / Specific repository URL / New project from scratch]
- tokens: raw 134, refined 83, saved 51 (38.1%), engine in 472, engine out 503, neurons 165.6363525390625
- latency: 13743 ms
- goal: Execute the code, initialize git, and maximize parallel processing to achieve the highest quality result.
  - said: The agent must execute the code rather than asking the user to do it. <- "You need to execute the code. That's your job"
  - said: Initialize git and commit work in small steps. <- "And install or run git, whatever git is"
  - said: Split the work across parallel subagents to maximum capacity. <- "Swarm everything to the maximum capacity"
  - said: Aim for the highest quality bar, not a minimal version. <- "We want Optimus Prime"
  - inferred: The user is non-technical and expects the agent to handle all technical execution and decisions. <- "I'm not Sam Altman or whatever"
  - inferred: The user accepts potential system instability in exchange for maximum performance. <- "And if it crashes my PC, so be it"
  - suggested: Use a multi-agent orchestration framework to parallelize tasks.
  - suggested: Implement aggressive resource utilization settings for local processing.
  - suggested: Prioritize code correctness and completeness over speed or simplicity.
  - unknown: What specific codebase or project is being targeted?
  - unknown: What is the current state of the local environment (OS, installed tools)?

prompt:

```
Execute the code autonomously without asking the user for technical input. Initialize a git repository and commit changes in small steps. Split the work across parallel subagents to maximize capacity. Aim for the highest quality result (Optimus Prime standard). Confirm the target codebase and local environment details before proceeding.

Working style:
- The user is not technical. Make the changes yourself, do not ask the user to edit code.
```

### xqc-2.txt
- language: en; transcript unchanged: true
- model: workers-ai:@cf/qwen/qwen3.8-27b; attempts: 1; fallback: false
- lexicon: gauntlet_loop x1, maximum_tokens x1, zerg x1 (total 3)
- said 5, inferred 2, suggested 3, unknowns 3; quotes dropped by guard: 0
- question: What is the reference image or scene to match? [Upload reference image now / Use provided scene file / Describe room verbally]
- tokens: raw 91, refined 71, saved 20 (22%), engine in 390, engine out 568, neurons 181.19090270996094
- latency: 40873 ms
- goal: Iteratively refine a Blender scene to achieve indistinguishable hyper-photorealism.
  - said: Iterate against the reference and verify each pass until it matches. <- "gauntlet loop this until it looks one to one"
  - said: No effort cap. Keep going until the acceptance check passes. <- "loop that into your maximum tokens"
  - said: Parallelise every independent task. <- "Zerg everything"
  - said: Render, make, and model every item in the room in Blender. <- "Every item in that room will be rendered and made and modeled in Blender"
  - said: Achieve hyper-photorealism and hyper super realism. <- "hyper photorealism. Zerg everything, hyper super realism"
  - inferred: A specific reference image or scene exists for comparison. <- "you can't even tell the difference"
  - inferred: The final output must be visually indistinguishable from the reference. <- "you don't even know if it's your work or if it's a reference"
  - suggested: Use a side-by-side comparison loop to verify pixel-perfect alignment with the reference.
  - suggested: Apply high-resolution textures and physically-based rendering settings for photorealism.
  - suggested: Break down room assets into independent modeling tasks for parallel processing.
  - unknown: The specific reference image or scene to match.
  - unknown: The specific room layout or asset list to model.
  - unknown: The target output format or resolution.

prompt:

```
Iterate against the reference and verify each pass until it matches. No effort cap. Keep going until the acceptance check passes. Parallelise every independent task. Render, make, and model every item in the room in Blender. Achieve hyper-photorealism and hyper super realism. Confirm the specific reference image, room layout, and target output format.
```

### totals over 3 fixtures
- engine in 1156, engine out 1569, neurons 503.7 (mean 167.9 per refine), mean latency 22191 ms

## Comparison: @cf/google/gemma-4-26b-a4b-it

### hinglish-1.txt
- language: hinglish; transcript unchanged: true
- model: workers-ai:@cf/google/gemma-4-26b-a4b-it; attempts: 1; fallback: false
- lexicon: none (total 0)
- said 3, inferred 1, suggested 1, unknowns 3; quotes dropped by guard: 0
- question: none
- tokens: raw 88, refined 44, saved 44 (50%), engine in 277, engine out 319, neurons 11.218181610107422
- latency: 7233 ms
- goal: Build a React-based website for a college fest with Google authentication.
  - said: Create a website for a college fest where users can sign up. <- "ek website banani hai college fest ke liye"
  - said: Implement Google login functionality. <- "login google wala chahiye"
  - said: Use React for the development. <- "react mein hai shayad"
  - inferred: The website must be scalable to handle high traffic. <- "pichli baar jab sab ek saath aaye the toh site crash ho gayi thi"
  - suggested: Ensure the site must not crash under heavy load.
  - unknown: Specific features required for the fest (e.g., event registration, ticketing, schedule).
  - unknown: Preferred backend or database for user data storage.
  - unknown: Deployment platform requirements.

prompt:

```
Develop a React-based college fest website that includes Google authentication. The system must be designed for high scalability to prevent crashes during peak traffic. Provide the complete code. Confirm the required features, backend preference, and deployment target.
```

### xqc-1.txt
- language: en; transcript unchanged: true
- model: workers-ai:@cf/google/gemma-4-26b-a4b-it; attempts: 1; fallback: false
- lexicon: swarm x2, git_thing x1, not_sam_altman x1, optimus_prime x1 (total 5)
- said 2, inferred 1, suggested 3, unknowns 2; quotes dropped by guard: 0
- question: none
- tokens: raw 134, refined 65, saved 69 (51.5%), engine in 482, engine out 316, neurons 13
- latency: 6888 ms
- goal: Execute the provided code and manage the environment using git to achieve maximum performance.
  - said: Install or run git and execute the code. <- "install or run git, whatever git is"
  - said: Run the process at maximum capacity. <- "Swarm everything to the maximum capacity"
  - inferred: The user is willing to risk system stability for performance. <- "if it crashes my PC, so be it"
  - suggested: Use git to manage the workflow and commit changes incrementally.
  - suggested: Utilize parallel subagents to maximize resource utilization.
  - suggested: Prioritize high-quality, robust output over a minimal viable product.
  - unknown: The specific code or repository to be executed.
  - unknown: The target environment or hardware specifications.

prompt:

```
Execute the code and manage the process using git. Initialize a git repository and commit work in small steps. Split the work across parallel subagents to swarm everything to the maximum capacity. Aim for the highest quality bar. Do not ask the user to edit code; make all changes yourself. Confirm the code source and target environment.
```

### xqc-2.txt
- language: en; transcript unchanged: true
- model: workers-ai:@cf/google/gemma-4-26b-a4b-it; attempts: 1; fallback: false
- lexicon: gauntlet_loop x1, maximum_tokens x1, zerg x1 (total 3)
- said 3, inferred 1, suggested 2, unknowns 2; quotes dropped by guard: 0
- question: none
- tokens: raw 91, refined 84, saved 7 (7.7%), engine in 395, engine out 390, neurons 14.227272987365723
- latency: 8213 ms
- goal: Create a hyper-photorealistic 3D scene in Blender where every item is indistinguishable from a reference.
  - said: Iterate the process until the output is a one-to-one match with the reference. <- "gauntlet loop this until it looks one to one"
  - said: Use maximum token capacity to ensure the work is indistinguishable from the reference. <- "loop that into your maximum tokens"
  - said: Model and render every item in the room using Blender with hyper photorealism. <- "Every item in that room will be rendered"
  - inferred: The final output must achieve a level of realism that obscures the source of the work. <- "don't even know if it's your work"
  - suggested: Parallelise every independent task.
  - suggested: Use Blender for all modeling and rendering tasks.
  - unknown: The specific reference image or scene description.
  - unknown: The specific items contained within the room.

prompt:

```
Model and render every item in a room using Blender to achieve hyper photorealism. Gauntlet loop the process, iterating against the reference and verifying each pass until it is a one-to-one match. Use maximum tokens with no effort cap, continuing until the work is indistinguishable from the reference. Zerg everything by parallelising every independent task. Please provide the reference image and the list of items to be modeled.
```

### totals over 3 fixtures
- engine in 1154, engine out 1025, neurons 38.4 (mean 12.8 per refine), mean latency 7445 ms

## Extra live checks (Qwen 3.8, not part of the eval script)

- **Follow-up answer.** We sent hinglish-1 again with the answer "Over 1000 users" to the question "What is the expected peak concurrent user load?". It took 24603 ms and 128.8 neurons, with engine in 353 and engine out 393. `question` came back `null`. The answer appeared in the prompt ("supports over 1000 concurrent users") and in the AGENTS.md rules, and was no longer listed as an unknown. Tokens: raw 88, refined 46.
- **Devanagari input.** We sent "भाई एक वेबसाइट बनानी है कॉलेज फेस्ट के लिए और लोग इन गूगल वाला चाहिए." (Whisper's transcription of a macOS Hindi TTS clip). It took 7450 ms and 108.4 neurons. Language came back `hi`. All three quotes stayed in Devanagari and passed the guard, and the prompt was in English. Tokens: raw 73, refined 27.

## Read

**Where the engine does well**

- All 8 live refine calls (5 Qwen, 3 Gemma) returned valid JSON on the first attempt. None needed a retry or fell back to the safe report.
- The quote guard dropped nothing in any live run. Both models copied quotes verbatim, including romanised Hinglish and Devanagari. The guard is exercised in the unit tests only.
- Symptoms were handled as the spec requires. In hinglish-1, "site crash ho gayi thi" became "must not crash under load", and the concrete fixes (load balancing, connection pooling) went to `suggested`.
- All three prompts are English and shorter than the transcript.

**Where it does badly**

- **Qwen 3.8 is slow and expensive for this job.** Mean latency was 22191 ms, and xqc-2 took 40873 ms. Mean cost was 167.9 neurons per refine, so the 10,000-neuron free day buys about 59 refines if nothing else uses it.
- **Gemma is far cheaper and faster on the same fixtures.** It averaged 12.8 neurons per refine (about 13x less) and 7445 ms mean latency. Its prompts covered every lexicon instruction without needing the code guard. In Qwen's xqc-1 prompt, the `not_sam_altman` instruction was appended by the code guard, because the model's own wording ("without asking the user for technical input") did not match the guard's cue list at the time. The cue list now accepts that wording.
- **Gemma's weaknesses.** It never asked a clarifying question. On xqc-1 it put lexicon instructions in `suggested` instead of `said`. Its xqc-2 prompt saved only 7 tokens (7.7%), against 20 (22%) for Qwen.
- **Qwen asked a question on every fixture,** even where the unknowns list already covered the gap. On xqc-2 it offered "Upload reference image now", an option the product cannot act on.
- **xqc-1 has no real task in it.** Both models correctly listed the codebase as unknown. Qwen also turned "And if it crashes my PC, so be it" into an inferred item, "accepts potential system instability", which is a fair reading but a little risky as agent guidance.
- **Qwen copies lexicon meanings into `said`.** For example, it listed "Split the work across parallel subagents" with the quote "Swarm everything to the maximum capacity". That is accurate but repeats the xQc counter.
- **Savings are small at this transcript length.** Prompts were 22% to 63% shorter than the transcripts. These clips are short, and they are already fairly dense.
