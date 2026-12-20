"""Optional local-only ONNX evaluation and search. No downloads at query time."""
import hashlib, json, os, sys, time
from pathlib import Path

directory = Path(os.environ["INTENTOS_EMBED_DIR"]).resolve()
sys.path.insert(0, str(directory / "libs"))
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

MODELS = {
    "multilingual-e5-small": ("f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193", "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39"),
    "paraphrase-multilingual-MiniLM-L12-v2": ("66fc00f5f29afcaff34092e1bdd20008ca3918265a82fb9695a551e510cc4ebc", "b60b6b43406a48bf3638526314f3d232d97058bc93472ff2de930d43686fa441"),
}
model = os.environ.get("INTENTOS_EMBED_MODEL", "multilingual-e5-small")
paths = [directory / (model+"-"+file) for file in ("model_quantized.onnx","tokenizer.json")]
for path, checksum in zip(paths, MODELS[model]):
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != checksum:
            raise ValueError("Unexpected model files")
options = ort.SessionOptions()
options.intra_op_num_threads = 3
session = ort.InferenceSession(str(paths[0]), options, providers=["CPUExecutionProvider"])
tokenizer = Tokenizer.from_file(str(paths[1]))
tokenizer.enable_padding(pad_id=tokenizer.token_to_id("<pad>"),pad_token="<pad>")
tokenizer.enable_truncation(max_length=128)

def encode(texts, role):
    prefix = role + ": " if model.startswith("multilingual-e5") else ""
    outputs = []
    for start in range(0,len(texts),24):
        batch = tokenizer.encode_batch([prefix + text[:4000] for text in texts[start:start+24]])
        ids = np.asarray([item.ids for item in batch], dtype=np.int64)
        mask = np.asarray([item.attention_mask for item in batch], dtype=np.int64)
        inputs = dict(input_ids=ids, attention_mask=mask, token_type_ids=np.zeros_like(ids))
        hidden = session.run(None, {i.name: inputs[i.name] for i in session.get_inputs()})[0]
        pooled = (hidden * mask[:,:,None].astype("float32")).sum(axis=1)
        outputs.append(pooled/np.linalg.norm(pooled,axis=1,keepdims=True).clip(min=1e-9))
    return np.vstack(outputs)

root = Path(__file__).resolve().parents[1]
rows = json.loads((root / "shared/retrievalData.json").read_text(encoding="utf8"))
actions = dict(line.split("|")[:2] for line in (root/"research/phrases.txt").read_text(encoding="utf8").splitlines())
documents = [name + " — " + (actions[name] if domain=="IntentOS" else domain) for name,domain,_ in rows]
digest = hashlib.sha256(json.dumps(documents).encode()).hexdigest()
cache = directory / f"{model}-{digest}.npy"
if "--prepare" in sys.argv:
    np.save(cache, encode(documents,"passage"))
    sys.exit()
index = np.load(cache,allow_pickle=False)
queries = json.loads((sys.stdin.buffer.read() if sys.argv[1]=="-" else Path(sys.argv[1]).read_bytes()).decode("utf-8-sig"))
t = time.perf_counter()
scores = encode(queries,"query") @ index.T
print(f"{model}: {len(queries)} queries in {time.perf_counter()-t:.3f}s",file=sys.stderr)
print(json.dumps([[dict(name=rows[i][0],domain=rows[i][1],source=rows[i][2],score=float(s[i]))
                   for i in s.argsort()[::-1][:10]] for s in scores]))
