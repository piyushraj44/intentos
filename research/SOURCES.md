# Vocabulary and model card

Downloaded 19 December 2026. The 1,101-entry references.json is a title-and-link index, not a copied dictionary of definitions. Duplicate titles collapse. Godot includes tutorial headings as well as terms. The extraction script saves links, not page prose. Check links and review changes when refreshing.

- MDN contributors, [MDN Glossary](https://developer.mozilla.org/en-US/docs/Glossary), [content license](https://github.com/mdn/content/blob/main/LICENSE.md), CC BY-SA 2.5 where applicable. See [scroll snap](https://developer.mozilla.org/en-US/docs/Glossary/Scroll_snap) versus [scroll-driven animation](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Scroll-driven_animations).
- CNCF contributors, [Cloud Native Glossary](https://glossary.cncf.io/) and [repository](https://github.com/cncf/glossary). Respect upstream attribution and terms.
- Godot Engine documentation contributors, [parallax](https://docs.godotengine.org/en/stable/tutorials/2d/2d_parallax.html), [environment and post-processing](https://docs.godotengine.org/en/stable/tutorials/3d/environment_and_post_processing.html), [global illumination](https://docs.godotengine.org/en/stable/tutorials/3d/global_illumination/introduction_to_global_illumination.html). [Godot documentation license](https://github.com/godotengine/godot-docs/blob/master/LICENSE.rst), CC BY 3.0.
- Security design references: [OWASP ASVS](https://owasp.org/projects/asvs), [input validation](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html), [authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html), [Cloudflare rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/). parse5 7.3.0 is MIT licensed.

## What was learned

phrases.txt is original synthetic training material in the form name | guidance | phrases. It includes 43 concept names and 193 example phrasings. The model is a multinomial logistic regression over binary unigram and bigram TF-IDF features. The browser and Worker consume compact pruned positive weights and exact terms. Rule matches, abstention thresholds and explicit user choices supplement the classifier. A separate exact phrase lookup indexes 622 multiword titles from the downloaded references. A lookup hit alone is not intent. No third-party glossary prose was ingested as training examples. No remote user conversations were collected. Qwen weights were not changed.

Rebuild from the repo root with Python and scikit-learn 1.8.0 using python research/train.py. To intentionally refresh the source index before training use python research/index.py with network access. No Python or remote service is needed for the shipped ranker. Run node --import tsx research/evaluate.mjs after npm ci. eval-before.json records the first 19/24 run. eval.json is 24/24 after explicitly addressing five misses, so this is a regression set, never an unbiased accuracy estimate. The scorer checks first prediction or abstention only. Test additional labels and wrong secondary suggestions separately.

## Boundaries

Phrase features currently use Latin alphanumerics. Some transliterated Hindi is supported through examples and cues. Native-script multilingual performance is unverified. Negation and instruction scope are approximate. No statistical calibration or long-term user profiling. The assistance scores use hand-selected priors and categorical choice distributions. The agent should ask before interpreting an optional effect as a requirement.

The runtime check operates on the generated offline index.html only. It is neither an arbitrary HTML sanitizer nor a backend certification. No real commerce, customer account, funds transfer, inventory persistence or OTP service is built here. The Worker inference guard is an approximate edge rate limit, not a global spend guarantee or complete DDoS defense. Confirm namespace ID 17019 is free before deploying.
