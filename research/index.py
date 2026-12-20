"""Build a local citation index of terms and links only. No copied definitions."""
import re,html,json,urllib.request,pathlib,sys
from urllib.parse import urljoin
root=pathlib.Path(__file__).resolve().parent
urls=['https://developer.mozilla.org/en-US/docs/Glossary','https://glossary.cncf.io/','https://docs.godotengine.org/en/stable/tutorials/2d/2d_parallax.html','https://docs.godotengine.org/en/stable/tutorials/3d/environment_and_post_processing.html','https://docs.godotengine.org/en/stable/tutorials/3d/global_illumination/introduction_to_global_illumination.html']
out={}
for i,url in enumerate(urls):
 s=pathlib.Path('/tmp/dict'+str(1+i)).read_text() if '--cached' in sys.argv else urllib.request.urlopen(url,timeout=30).read().decode()
 if i==0: pairs=re.findall(r'<a [^>]*href="(/en-US/docs/Glossary/[^"#]+)"[^>]*>([^<]{2,70})</a>',s)
 elif i==1: pairs=re.findall(r'<a href=(/[-a-z0-9]+/) [^>]+><span>([^<]+)</span>',s)
 else:
  pairs=re.findall(r'<a [^>]*href="([^"#]+\.html)"[^>]*>([^<]{3,70})</a>',s)
  pairs=[(p,t) for p,t in pairs if '/tutorials/' in urljoin(url,p) and len(t.split())<=5]
  pairs+=[(a,b) for b,a in re.findall(r'<h[123][^>]*>([^<]+)<a [^>]*href="(#[^"]+)"',s)]
 print(url,len(pairs))
 for p,t in pairs:
  if t.strip() and urljoin(url,p).startswith(('https://developer.mozilla.org/','https://glossary.cncf.io/','https://docs.godotengine.org/')):out[html.unescape(t.strip())]=urljoin(url,p)
(root/'references.json').write_text(json.dumps(out,indent=2,ensure_ascii=False,sort_keys=True)+'\n')
