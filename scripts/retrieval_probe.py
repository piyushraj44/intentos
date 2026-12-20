"""Small model selection probe, never count as independent evaluation."""
import json, subprocess, os, sys, time
from pathlib import Path
examples = [
 ("blur things outside the plane of focus","Depth of field"),
 ("keep a stash of reusable bullets","Object pooling"),
 ("restrict which roles may edit records","Role-based access control"),
 ("discard work if any write fails","Atomic transaction"),
 ("reduce the gap between soft and loud notes","Dynamic range compression"),
 ("when typing wait for a pause to search","Debouncing"),
 ("इंटरनेट के बिना भी काम करे","Offline-first"),
 ("खेल खिलाड़ी के हिसाब से कठिन हो","Adaptive difficulty"),
 ("দূরের বস্তু কম বিস্তারিত দেখাবে","Level of detail"),
 ("নেট ছাড়াই চলবে","Offline-first"),
 ("haar jaane par game thoda aasaan ban jaye","Adaptive difficulty"),
 ("phone aur desktop dono ke size pe fit ho","Responsive design"),
]
for model in ("multilingual-e5-small","paraphrase-multilingual-MiniLM-L12-v2"):
    start=time.perf_counter()
    output=subprocess.check_output([sys.executable,str(Path(__file__).with_name("retrieval_dense.py")),"-"],
        env=dict(os.environ,INTENTOS_EMBED_MODEL=model), input=json.dumps([x[0] for x in examples]).encode())
    ranks=[next((i+1 for i,r in enumerate(results) if r["name"]==gold),99)
           for (_,gold),results in zip(examples,json.loads(output))]
    print(model,ranks,[sum(i<=k for i in ranks) for k in (1,3,10)],round(time.perf_counter()-start,3))
