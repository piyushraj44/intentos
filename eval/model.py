"""Local-only zero-shot probe for the cached model, separate from production Ollama."""
from pathlib import Path
import hashlib, os, sys, json, time
os.environ.update(USE_TF="0", HF_HUB_OFFLINE="1")
import torch, psutil
from transformers import AutoModelForCausalLM, AutoTokenizer

root = Path(__file__).parent
data = (root / 'frozen.txt').read_text(encoding='utf8')
assert hashlib.sha256(data.encode()).hexdigest() == '1b5837b370ef3589495a9bb19ebee7f19947fba462b9568145faeb69b027a1d7'
texts = [line.split('|')[2] for line in data.splitlines() if not line.startswith('#')]
name = os.environ.get('INTENTOS_QWEN_DIR', 'Qwen/Qwen3-0.6B')
torch.set_num_threads(min(4,torch.get_num_threads()))
tokenizer = AutoTokenizer.from_pretrained(name,local_files_only=True)
model = AutoModelForCausalLM.from_pretrained(name,use_safetensors=True,local_files_only=True).eval()
instruction = ("Name the technical concepts requested by the user. Use short established English terms. "
               "Ignore negated terms and speculative causes. Return only a JSON array of strings. "
               "For ambiguous or unrelated requests return [].")
sample = '--sample' in sys.argv
with (root / ('sample.jsonl' if sample else 'model.jsonl')).open('w', encoding='utf8') as out, torch.inference_mode():
    for i, text in enumerate(texts):
        if sample and i % 13: continue
        start = time.perf_counter()
        ids = tokenizer.apply_chat_template([dict(role='system', content=instruction), dict(role='user', content=text)],
                    add_generation_prompt=True, enable_thinking=False, return_tensors='pt', return_dict=True)
        result = model.generate(**ids, max_new_tokens=45,do_sample=False,top_k=None,top_p=None,temperature=None)
        n = ids.input_ids.shape[1]
        raw = tokenizer.decode(result[0,n:],skip_special_tokens=True).strip()
        try:
            terms = json.loads(raw)
            if not isinstance(terms,list) or not all(isinstance(t,str) for t in terms): terms = None
        except ValueError:
            terms = None
        print(json.dumps(dict(i=i,terms=terms,raw=raw,ms=1000*(time.perf_counter()-start),
                         input=n, output=len(result[0])-n,rss=psutil.Process().memory_info().rss)),file=out,flush=True)

