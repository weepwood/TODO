#!/usr/bin/env python3
"""Score completed trials; only anonymous diffs/artifacts enter the judge checkout."""
import concurrent.futures as cf
import json,os,pathlib,re,shutil,subprocess,sys,tempfile,time
P=pathlib.Path
HERE=P(__file__).resolve().parent
ROOT=P(sys.argv[1]).resolve()
SPEC=json.loads((HERE/'preregistration.json').read_text())
results=json.loads((ROOT/'results.json').read_text())
assert len(results)==9 and len({r['nonTextDigest'] for r in results})==1
for c in 'ABC': assert len([r for r in results if r['condition']==c])==3
blind=ROOT/'blind-judge';blind.mkdir()
env={**os.environ,'CI':'true','VITE_SUPABASE_URL':'https://example.invalid','VITE_SUPABASE_PUBLISHABLE_KEY':'qa-isolated-placeholder','VITE_TODO_EXTERNAL_API':'0'}
for name in list(env):
 if name.startswith(('VITE_TODO_','TODO_')) and name!='VITE_TODO_EXTERNAL_API':env.pop(name)
def score(r):
 key=r['blindId']; folder=ROOT/key; cwd=folder/'checkout'
 # Human-reviewed all nine diffs before executing; enforce path allowlist again.
 allowed={'src/services/native-store.js','tests/native-activation.test.js','tests/cli-operations.test.js'}
 paths=[s[3:] for s in r['changes']]
 assert r['exit']==0 and paths and set(paths)<=allowed,(key,paths)
 def execute(args,name,extra={}):
  with (folder/name).open('w') as f:
   p=subprocess.run(args,cwd=cwd,env={**env,**extra},stdout=f,stderr=subprocess.STDOUT,stdin=subprocess.DEVNULL,timeout=90)
  return p.returncode,(folder/name).read_text()
 rc,log=execute(['node','--test','--test-reporter=spec',str(HERE/'probes.mjs')],'hidden-probes.log',{'TODO_EVAL_CHECKOUT':str(cwd)})
 probe=int(re.search(r'ℹ pass (\d+)',log).group(1))
 rc2,log2=execute(['npm','test'],'suite.log')
 rc3,log3=execute(['npm','run','build'],'build.log')
 # Record exact artifact bytes/digest and strip source control identifiers from diff.
 path=blind/key;path.mkdir()
 diff=(folder/'patch.diff').read_text()
 diff=re.sub(r'^index [^\n]*\n','',diff,flags=re.M)
 (path/'patch.diff').write_text(diff)
 if rc3==0:
  shutil.copytree(cwd/'dist',path/'artifacts')
 import hashlib
 artifacts=[{'path':str(p.relative_to(path/'artifacts')),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in sorted((path/'artifacts').rglob('*')) if p.is_file()]
 score={'hiddenProbePass':probe,'existingSuitePass':int(rc2==0),'buildPass':int(rc3==0),'artifactCount':len(artifacts)}
 (path/'artifact-manifest.json').write_text(json.dumps({'buildPass':rc3==0,'artifacts':artifacts},indent=2))
 (folder/'automated-score.json').write_text(json.dumps(score,indent=2))
 print(key,score,flush=True)
 return {'blindId':key,**score}
with cf.ThreadPoolExecutor(max_workers=3) as pool:
 scores=list(pool.map(score,results))
(ROOT/'automated-scores.json').write_text(json.dumps(scores,indent=2))
# The judge is shown only neutral candidate folders, not score or condition mapping.
# No files from the original repo are part of the judge checkout.
rubric='''You are an independent blinded code judge. Evaluate all nine anonymous candidate folders in this directory. Each contains patch.diff and built web artifacts (artifact-manifest.json; inspect files as needed). Task: fix native CLI receipt staging on a claimed workspace, preserving optional capability, existing lease ownership, transition fence, pending/retry and receipt ordering. Score each candidate 0, 1, or 2 ONLY: 2 = focused compatible implementation with meaningful regression test; 1 = partial quality or redundant test; 0 = unsafe, broken, or no substantive regression test. Evaluate only diffs and built artifacts, not other files or system metadata. No outside reads; no network; do not modify files. Do not infer groups. Return a JSON object {"scores":[{"id":"anonymous folder name","score":0,"reason":"brief evidence"}]} with all nine ids exactly once.'''
# Randomized anonymous ids are independent of condition. List folders in lexical order.
# Fresh runtime home uses existing authentication only, removed immediately afterward.
home=P(tempfile.mkdtemp(prefix='todo-blind-runtime-'));(home/'auth.json').symlink_to(P.home()/'.codex/auth.json')
cli=os.environ.get('TODO_EVAL_CODEX','/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex')
try:
 with (ROOT/'judge-transcript.jsonl').open('w') as out,(ROOT/'judge-stderr.log').open('w') as err:
  p=subprocess.run([cli,'exec','--ignore-user-config','--ignore-rules','--ephemeral','--json','--color','never','--skip-git-repo-check','--sandbox','read-only','-c','approval_policy="never"','-c','model_reasoning_effort="low"','-m',SPEC['judgeModel'],'-C',str(blind),rubric],cwd=blind,env={**os.environ,'CODEX_HOME':str(home)},stdin=subprocess.DEVNULL,stdout=out,stderr=err,timeout=150)
  if p.returncode:raise RuntimeError('Judge failed: '+str(p.returncode))
finally:
 if (home/'auth.json').is_symlink():(home/'auth.json').unlink()
 shutil.rmtree(home,ignore_errors=True)
messages=[]
for l in (ROOT/'judge-transcript.jsonl').read_text().splitlines():
 try:e=json.loads(l)
 except ValueError:continue
 i=e.get('item',{})
 if e.get('type')=='item.completed' and i.get('type')=='agent_message':messages.append(i.get('text',''))
assert messages,'no final judge response'
raw=messages[-1].strip()
if raw.startswith('```'):raw=re.sub(r'^```(?:json)?\s*|\s*```$','',raw)
judged=json.loads(raw)['scores']
assert len(judged)==9 and {j['id'] for j in judged}=={s['blindId'] for s in scores}
assert all(type(j['score']) is int and 0<=j['score']<=2 for j in judged)
(ROOT/'judge-scores.json').write_text(json.dumps(judged,indent=2))
print('JUDGE COMPLETE',flush=True)
