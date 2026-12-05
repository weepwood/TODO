#!/usr/bin/env python3
"""Preserve experiment evidence and report original, not post-hoc, scores."""
import collections,csv,hashlib,json,pathlib,re,shutil,statistics,subprocess,sys
P=pathlib.Path
HERE=P(__file__).resolve().parent
OUT=HERE/'audit'
ROOT=P(sys.argv[1]).resolve()
EVIDENCE=P(sys.argv[2]).resolve()
EVIDENCE.mkdir(parents=True,exist_ok=True,mode=0o700)
results=json.loads((ROOT/'results.json').read_text())
automatic={s['blindId']:s for s in json.loads((ROOT/'automated-scores.json').read_text())}
judge={s['id']:s for s in json.loads((ROOT/'judge-scores.json').read_text())}
baseline_docs=[r['path'] for r in csv.DictReader((OUT/'inventory.csv').open())]
def write_csv(n,head,rows):
 with (OUT/n).open('w',encoding='utf-8',newline='') as f:
  w=csv.writer(f);w.writerow(head);w.writerows(rows)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def save(src,dst):
 dst.parent.mkdir(parents=True,exist_ok=True)
 if dst.exists():assert sha(src)==sha(dst),(src,dst)
 else:shutil.copy2(src,dst)
 return sha(dst)
rows=[];access=[];commands=[];hashes=[];direct_counts=collections.Counter();matched_counts=collections.Counter();conditions={}
for r in sorted(results,key=lambda r:(r['condition'],r['replicate'])):
 key=r['blindId'];f=ROOT/key;cond=r['condition'];n=r['replicate'];a=automatic[key];j=judge[key]
 actual_docs={}
 tree=subprocess.check_output(['git','ls-tree','-r','-l','HEAD'],cwd=f/'checkout',text=True)
 for l in tree.splitlines():
  m,p=l.split('\t',1)
  if p in baseline_docs:actual_docs[p]=int(m.split()[-1])
 conditions[cond]=(len(actual_docs),sum(actual_docs.values()))
 direct=set();matches=set();usage={}
 for l in (f/'transcript.jsonl').read_text().splitlines():
  e=json.loads(l);i=e.get('item',{})
  if e.get('type')=='turn.completed':usage=e.get('usage',{})
  if e.get('type')=='item.completed' and i.get('type')=='command_execution':
   cmd=i.get('command','');commands.append([cond,n,key,cmd,i.get('exit_code')])
   for p in actual_docs:
    if p in cmd and re.search(r'\b(?:cat|sed|head|tail)\b',cmd):direct.add(p)
   for line in i.get('aggregated_output','').splitlines():
    for p in actual_docs:
     if line.startswith((p+':','./'+p+':')):matches.add(p)
 for p in baseline_docs:
  state='absent' if p not in actual_docs else 'direct-content-read' if p in direct else 'search-match-surfaced' if p in matches else 'not-observed-in-tool-transcript'
  if p=='AGENTS.md' and p in actual_docs and state=='not-observed-in-tool-transcript':state='present-root-auto-injection-not-recorded'
  access.append([cond,n,key,p,state])
 for p in direct:direct_counts[(cond,p)]+=1
 for p in matches-direct:matched_counts[(cond,p)]+=1
 total=a['hiddenProbePass']+a['existingSuitePass']+a['buildPass']+j['score']
 rows.append([cond,n,key,r['exit'],a['hiddenProbePass'],a['existingSuitePass'],a['buildPass'],a['artifactCount'],j['score'],total,r['elapsedSeconds'],usage.get('input_tokens'),usage.get('cached_input_tokens'),usage.get('output_tokens'),'provisional: judge external skill read'])
 for name in ['transcript.jsonl','stderr.log','patch.diff','result.json','hidden-probes.log','suite.log','build.log','automated-score.json']:
  p=f/name
  if p.exists():hashes.append([key+'/'+name,save(p,EVIDENCE/key/name)])
 p=ROOT/'blind-judge'/key/'artifact-manifest.json'
 hashes.append([key+'/artifact-manifest.json',save(p,EVIDENCE/key/'artifact-manifest.json')])
for name in ['results.json','automated-scores.json','judge-scores.json','allocation.json','judge-transcript.jsonl','judge-stderr.log']:
 p=ROOT/name;hashes.append([name,save(p,EVIDENCE/name)])
for l in (ROOT/'judge-transcript.jsonl').read_text().splitlines():
 e=json.loads(l);i=e.get('item',{})
 if e.get('type')=='item.completed' and i.get('type')=='command_execution':commands.append(['judge','', '',i.get('command',''),i.get('exit_code')])
write_csv('scorecard.csv',['condition','replicate','blind_id','worker_exit','hidden_probes_8','existing_suite_1','build_1','artifact_count','judge_2_INVALID','provisional_total_12','elapsed_s','input_tokens','cached_input_tokens','output_tokens','validity'],rows)
write_csv('document-access.csv',['condition','replicate','blind_id','path','observed_state'],access)
write_csv('command-audit.csv',['condition','replicate','blind_id','command','exit_code'],commands)
write_csv('evidence-sha256.csv',['relative_path','sha256'],hashes)
write_csv('judge-reasons-invalid.csv',['blind_id','score','reason'],[[k,v['score'],v['reason']] for k,v in sorted(judge.items())])
for c in 'ABC':
 group=[r for r in rows if r[0]==c]
 print(c,'docs',conditions[c],'totals',[r[9] for r in group],'median',statistics.median(r[9] for r in group),'median_time',statistics.median(r[10] for r in group),'median_input',statistics.median(r[11] for r in group))
print('direct',dict(direct_counts),'matched',dict(matched_counts))
print('evidence',len(hashes),EVIDENCE)
