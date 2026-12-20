# Evidence and tradeoffs

[Multilingual entity linking](https://arxiv.org/abs/2011.02690) separates mention context from candidate entities. [Retrieval survey](https://arxiv.org/abs/2103.04831) motivates recall followed by reranking. Use literal spans, aliases and per-clause decomposition. Expansion may retrieve the wrong sense. [Zero-shot entailment](https://arxiv.org/abs/1909.00161) can rank hypotheses but still depends on a candidate set. Reserve a generative path for unfamiliar terms. [Ollama structured output](https://docs.ollama.com/api/generate) constrains syntax. [Qwen sizes](https://ollama.com/library/qwen3.5/tags) offer a local quality and memory tradeoff. The existing 4K context and repair cap bound work. Record actual token counters including retries. Schema validity cannot establish fidelity.

[Preference elicitation under cost](https://storage.googleapis.com/lacuna-pdfs-lunar-airport-385023/pdfs/f6/5c/f65ce6ffc340e43b5fb7478757cbb72f9eb25876557a363ce95467afbd6b10a0.pdf) motivates ranking decisions by expected benefit per interaction. Do not infer competence from language. Use reversible visual choices and explicit corrections. [Impeccable](https://github.com/pbakaus/impeccable) is already present. Use its offline detector as advisory, test real hierarchy, task completion and contrast independently. [Playwright with axe](https://playwright.dev/docs/accessibility-testing) covers a subset of accessibility. Lighthouse adds lab performance, manual keyboard and screen reader checks remain necessary.

[Agent Skills](https://agentskills.io/home) supports staged disclosure. Retain the [pinned MIT pstack subset](packages/broker/vendor/pstack/NOTICE.md) for prototype and repair policy only. Avoid importing third-party agent instructions. [RTK editions](https://github.com/rtk-ai/rtk/blob/develop/docs/guide/resources/editions.md) have differing licenses. Existing digest handles preserve recoverability without another daemon. [MCP trust requirements](https://modelcontextprotocol.io/specification/2025-06-18) support short-lived allowlisted local tools and explicit remote consent.

## Tool review

- Keep existing [Three.js glTF](https://threejs.org/manual/pages/loading-3d-models.html) pipeline. Babylon.js overlaps rendering. Rapier adds WASM for collisions only when the existing simulation is inadequate. Blender Python and glTF Transform are offline preparation candidates. Validate dimensions and material budgets before import. [Poly Haven assets](https://polyhaven.com/license) are CC0, check API terms separately.
- Prefer fixed inline icons and bundled licensed fonts. Lucide and Phosphor are alternatives for missing symbols. Preserve per-file licenses and OFL notices. CSS and native scroll timelines cover lightweight motion. Defer GSAP and Motion until a timeline needs them. FFmpeg is local and build-license dependent. [Remotion](https://www.remotion.dev/docs/acknowledgements) adds a render toolchain and separate licensing considerations.
- [Figma MCP](https://help.figma.com/hc/en-us/articles/39252411778583-Figma-MCP-server-FAQs) depends on seat limits. Stitch requires credentials and cost verification. Both remain off. Tool recommendations confer no execution permissions.

## Related engineering evidence

See [retrieval experiments and source licenses](research/RETRIEVAL.md) and [security and edge decisions](research/SECURITY_EDGE.md). Remote execution is excluded from the local evaluation. Current product behavior and costs must be rechecked before enabling an external provider.

## Measurement

Use a functional unit of one accepted task including failed calls, setup and verification. [GSF reference implementations](https://greensoftware.foundation/articles/introducing-gsf-reference-implementations/) motivate end-to-end measurement. [Li et al.](https://arxiv.org/abs/2304.03271) show location and time sensitivity of water use. Report measured kWh intervals multiplied by matching grid gCO₂e/kWh and water L/kWh intervals. Distinguish direct cooling and electricity supply. Unavailable factors mean unavailable results. No conversion from token counts to water or energy.
