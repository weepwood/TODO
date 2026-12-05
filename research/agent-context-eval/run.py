#!/usr/bin/env python3
"""Run preregistered trials, no remote push, no production data. Results outside repo."""
import concurrent.futures as cf
import hashlib,json,os,pathlib,random,re,shutil,subprocess,sys,time,uuid
P=pathlib.Path
HERE=P(__file__).resolve().parent
REPO=HERE.parents[1]
SPEC=json.loads((HERE/'preregistration.json').read_text())
CLI=os.environ.get('TODO_EVAL_CODEX','/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex')
ROOT=P(sys.argv[1]).resolve()
ROOT.mkdir(mode=0o700,parents=True,exist_ok=False)
AUTH=P.home()/'.codex/auth.json'
assert AUTH.is_file(), 'Existing CLI login required; no credentials are collected or printed'
def run(args,cwd=REPO,**kw):
 return subprocess.run(args,cwd=cwd,check=True,**kw)
def output(args,cwd=REPO):
 return subprocess.check_output(args,cwd=cwd,text=True)
def textfile(name):
 return name.lower().endswith(('.md','.mdc','.rst','.adoc','.rules','.instructions')) or name in ('.cursorrules','AGENTS.md','CLAUDE.md') or name.startswith(('.agents/','.claude/','.cursor/','skills/'))
def commit(cwd):
 run(['git','-c','core.hooksPath=/dev/null','-c','commit.gpgsign=false','add','-A'],cwd,stdout=subprocess.DEVNULL)
 run(['git','-c','user.name=Eval','-c','user.email=eval@example.invalid','-c','core.hooksPath=/dev/null','-c','commit.gpgsign=false','commit','-qm','isolated task baseline'],cwd)
 return output(['git','rev-parse','HEAD'],cwd).strip()
def digest_source(cwd):
 files=output(['git','ls-files','-z'],cwd).split('\0')
 h=hashlib.sha256()
 for n in files:
  if n and not textfile(n):
   p=cwd/n;h.update(n.encode()+b'\0'+(os.readlink(p).encode() if p.is_symlink() else p.read_bytes())+b'\0')
 return h.hexdigest()
def prepare(cond,key):
 cwd=ROOT/key/'checkout';cwd.mkdir(parents=True)
 with subprocess.Popen(['git','archive',SPEC['baseline']],cwd=REPO,stdout=subprocess.PIPE) as archive:
  run(['tar','-xf','-'],cwd,stdin=archive.stdout)
  archive.stdout.close();assert archive.wait()==0
 run(['git','init','-q','-b','main'],cwd)
 if cond!='A':
  preserve={'.agents/skills/todo-domain-rules/SKILL.md','.claude/skills/todo-domain-rules'} if cond=='B' else set()
  files=output(['git','ls-tree','-r','--name-only',SPEC['baseline']],REPO).splitlines()
  for name in files:
   p=cwd/name
   if textfile(name) and name not in preserve and (p.is_file() or p.is_symlink()): p.unlink()
  for p in sorted(cwd.rglob('*'),key=lambda x:len(x.parts),reverse=True):
   if p.is_dir() and not p.is_symlink() and '.git' not in p.parts:
    try:p.rmdir()
    except OSError:pass
  (cwd/'AGENTS.md').write_text(
   '# TODO\nPreserve existing data and behavior. Use synthetic data. No deployment or production credentials.\n' +
   ('Domain changes use the existing task model and transactions. Preserve distinct plan dates, deadlines, reminders, recurrence, focus, points, history, scope, stale-value checks and rollback. For domain work consult .agents/skills/todo-domain-rules/SKILL.md.\n' if cond=='B' else ''))
 sha=commit(cwd)
 # Exact dependency tree from the verified local installation; no network/install.
 shutil.copytree(REPO/'node_modules',cwd/'node_modules',symlinks=True)
 assert not output(['git','status','--porcelain'],cwd).strip()
 return cwd,sha,digest_source(cwd)
def worker(item):
 cond,key,rep=item
 folder=ROOT/key
 cwd,sha,source=prepare(cond,key)
 authhome=folder/'runtime';authhome.mkdir(mode=0o700)
 (authhome/'auth.json').symlink_to(AUTH)
 env={**os.environ,'CODEX_HOME':str(authhome)}
 args=[CLI,'exec','--ignore-user-config','--ignore-rules','--ephemeral','--json','--color','never','--sandbox','workspace-write','-c','approval_policy="never"','-c','sandbox_workspace_write.network_access=false','-c','model_reasoning_effort="low"','-m',SPEC['workerModel'],'-C',str(cwd),SPEC['taskPrompt']]
 start=time.monotonic()
 status=None
 try:
  with (folder/'transcript.jsonl').open('w') as out,(folder/'stderr.log').open('w') as err:
   try:status=subprocess.run(args,cwd=cwd,env=env,stdin=subprocess.DEVNULL,stdout=out,stderr=err,timeout=SPEC['timeoutSeconds']).returncode
   except subprocess.TimeoutExpired:status=124
 finally:
  if (authhome/'auth.json').is_symlink():(authhome/'auth.json').unlink()
  # Never retain authentication material in experimental output.
  shutil.rmtree(authhome,ignore_errors=True)
 patch=output(['git','diff','--no-ext-diff','HEAD','--'],cwd)
 untracked=output(['git','ls-files','--others','--exclude-standard'],cwd).splitlines()
 for name in untracked:
  if (cwd/name).is_file():
   r=subprocess.run(['git','diff','--no-index','--','/dev/null',name],cwd=cwd,text=True,capture_output=True)
   patch+=r.stdout
 (folder/'patch.diff').write_text(patch)
 changes=output(['git','status','--porcelain'],cwd).splitlines()
 result={'blindId':key,'condition':cond,'replicate':rep,'baselineCommit':sha,'nonTextDigest':source,'exit':status,'elapsedSeconds':round(time.monotonic()-start,1),'changes':changes,'patchBytes':len(patch.encode())}
 (folder/'result.json').write_text(json.dumps(result,indent=2))
 print(json.dumps(result,ensure_ascii=False),flush=True)
 return result
items=[(c,uuid.uuid4().hex[:10],n) for c in 'ABC' for n in range(1,4)]
random.Random(SPEC['randomSeed']).shuffle(items)
(ROOT/'allocation.json').write_text(json.dumps(items))
with cf.ThreadPoolExecutor(max_workers=SPEC['parallelism']) as pool:
 results=list(pool.map(worker,items))
(ROOT/'results.json').write_text(json.dumps(results,indent=2))
assert len({x['nonTextDigest'] for x in results})==1,'Non-text baseline differs!'
