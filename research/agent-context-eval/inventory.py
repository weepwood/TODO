#!/usr/bin/env python3
"""Inventory baseline text, with conservative claim-level triage (not an automatic deletion tool)."""
import collections,csv,hashlib,pathlib,re,subprocess
P=pathlib.Path
HERE=P(__file__).resolve().parent
ROOT=HERE.parents[1]
BASE='bf7e314'
OUT=HERE/'audit'
OUT.mkdir(exist_ok=True)
def git(*args):return subprocess.check_output(['git',*args],cwd=ROOT)
def kind(name,mode):
 if mode=='120000':return 'skill-alias'
 if name.endswith('/LICENSE'):return 'license'
 if name in ('AGENTS.md','CLAUDE.md') or name.startswith('.cursor/'):return 'auto-instructions'
 if name.startswith('.agents/skills/'):
  return 'developer-skill' if name.endswith('/SKILL.md') else 'vendor-reference'
 if name.startswith('skills/'):return 'distributed-product-skill'
 if name in ('README.md','ANDROID.md','RELEASE.md','CHANGELOG.md'):return 'user-release-reference'
 if name in ('DESIGN.md','docs/FEATURES.md','docs/ACTIVE.md','docs/design-system.md','docs/functional-roadmap.md','docs/OPEN-SOURCE.md'):return 'mixed-active-spec'
 return 'historical-evidence-or-spec'
def in_scope(n):return n.lower().endswith(('.md','.mdc','.rst','.adoc','.rules','.instructions')) or n=='.cursorrules' or n.startswith(('.agents/','.claude/','.cursor/','skills/'))
records=[]
for item in git('ls-tree','-r','-l','-z',BASE).split(b'\0'):
 if not item:continue
 meta,raw=item.split(b'\t',1);mode,t,sha,size=meta.decode().split();name=raw.decode()
 if not in_scope(name):continue
 data=git('show',BASE+':'+name)
 assert len(data)==int(size)
 records.append((name,mode,sha,data,kind(name,mode)))
# Each candidate citation is grounded in an actual repository path.
# Matching is triage, not proof of semantic equivalence.
rules=[
 (r'CI|Runner|分片|门禁|验收.*SHA|workflow_dispatch|ci-scope|发布门禁','mechanically-enforceable','scripts/ci-scope.mjs;tests/ci-scope.test.js;tests/release-gate.test.js'),
 (r'原生.*(?:SQLite|存储|保存)|CLI.*(?:回执|事务|版本)|原子|租约|作用域|回滚|撤销|恢复|冲突|备份','mechanically-enforceable','tests/native-activation.test.js;tests/native-cli-lease.test.js;tests/operation-history.test.js;tests/storage-sync.test.js'),
 (r'RLS|CAS|同步|OAuth|权限|ACL|认证','mechanically-enforceable','tests/capture-acl.test.js;tests/social-auth.test.js;tests/sync-reliability.test.js'),
 (r'试验|合成数据|隔离.*端口|4178|VITE_TODO','mechanically-enforceable','src/core/isolated-qa.js;tests/isolated-qa.test.js'),
 (r'计划日期|截止|提醒|重复|积分|专注|任务生命周期|智能清单|自动化','mechanically-enforceable','tests/domain.test.js;tests/reminder-followups.test.js;tests/monthly-recurrence.test.js;tests/points.test.js;tests/task-workflow.test.js'),
 (r'Radix|dnd-kit|FullCalendar|Tiptap|Lucide|Token|CSS|像素|px\b|ms\b|prefers-reduced-motion|圆角|焦点|浮层|组件','mechanically-enforceable','tests/design-ownership.test.js;tests/detail-motion.test.js;src/design-system/tokens.css'),
 (r'Node 20|npm run android:build|--target aarch64|--apk','mechanically-enforceable','package.json;tests/android-build.test.js'),
 (r'todo schema|operation_api|todo doctor|previewId|request-id|schema\.json','restates-code-or-types','src-tauri/src/cli.rs;docs/ai-integration/cli-schema.json;tests/cli-operations.test.js'),
]
irreducible=re.compile(r'用户.*(?:明确|授权|同意|确认|本人)|未经|不擅自|不主动|不自动(?:登录|绑定|安装|推送|合并|发布)|正式(?:数据|凭据|账号)|优先(?:改善|复用|完善)|不(?:必要|盲目|扩张)|权衡|取舍|审美|品牌|可发现性|未知|实际缺陷|不声称')
historical=re.compile(r'(?:已(?:通过|完成|修复|执行|验证|提交|观察|发现|部署)|未(?:执行|运行|验证|发布|部署|通过)|实测|复现|候选.*冻结|[0-9]{4}-[0-9]{2}-[0-9]{2}|\b[0-9]+/[0-9]+\b|\b[0-9a-f]{7,40}\b|Actions #?\d+)')
directive=re.compile(r'必须|禁止|不得|应当|不允许|仅|优先|保留|避免|不得|require|must|never|should|do not',re.I)
# Explicit, reviewed whole-claim replacements used to justify the actual pruning.
reviewed=[
 ('AGENTS.md',r'当前 CI 效率专项使用|4197 正常预览|4318 独立 QA','irreducible-judgment','obsolete branch/port-specific operational note; historical Git baseline retained','remove-stale'),
 ('AGENTS.md',r'分级 CI 见|每日先以 node scripts/ci-scope|日常先以 node scripts/ci-scope','mechanically-enforceable','scripts/ci-scope.mjs;tests/ci-scope.test.js;tests/release-gate.test.js','replace-with-checks'),
 ('AGENTS.md',r'计划日期|截止|提醒|重复实例|积分|专注','mechanically-enforceable','tests/domain.test.js;tests/monthly-recurrence.test.js;tests/points.test.js;tests/operation-history.test.js','consolidate; retain safety judgment'),
 ('CLAUDE.md',r'先读 AGENTS','restates-code-or-types','root instruction source; remove duplicated routing','consolidate'),
 ('.agents/skills/todo-development/SKILL.md',r'4197|普通开发不启动长测','irreducible-judgment','obsolete port; root authorization and risk policy','remove-stale'),
 ('.agents/skills/todo-ui-integration/SKILL.md',r'4178|4197','mechanically-enforceable','src/core/isolated-qa.js;tests/isolated-qa.test.js','replace-with-gate; preserve test isolation'),
 ('.agents/skills/todo-domain-rules/SKILL.md',r'计划日期|截止日期|提醒|重复实例|积分','mechanically-enforceable','tests/domain.test.js;tests/monthly-recurrence.test.js;tests/reminder-followups.test.js;tests/points.test.js','consolidate; no automatic deletion'),
 ('ANDROID.md',r'构建参数约定|已固定 --target','mechanically-enforceable','package.json;tests/android-build.test.js;.github/workflows/android.yml;.github/workflows/signed-release.yml','reference only; actual checks no longer parse prose'),
]
def classify(path,k,claim):
 for p,rx,c,e,d in reviewed:
  if p==path and re.search(rx,claim):return c,'reviewed',e,d
 if k in ('license','skill-alias'):return 'non-instruction','reviewed','Git blob and license/alias metadata','preserve license/alias as applicable'
 if claim.startswith(('---','#')) or not re.search(r'[A-Za-z\u4e00-\u9fff]',claim):return 'non-instruction','structural','Markdown structure','not a claim'
 if k=='vendor-reference':return 'irreducible-judgment','candidate','vendor reference; not evaluated as product instruction','retain pending specialized eval'
 if k in ('historical-evidence-or-spec','user-release-reference') and historical.search(claim) and not directive.search(claim):return 'non-instruction','candidate','historical or operational evidence; verify at recorded revision','archive/reference only'
 if irreducible.search(claim):return 'irreducible-judgment','candidate','requires human intent or judgment; not proven by a test','retain pending semantic review/eval'
 for rx,c,e in rules:
  if re.search(rx,claim,re.I):return c,'candidate',e,'verify exact semantics before pruning'
 # A claim can only be marked proven redundant after source-level review.
 if re.search(r'(?:src/|package\.json|\.test\.js|\.rs\b|\.mjs\b|schema\.json)',claim):return 'restates-code-or-types','candidate','explicit executable source reference in claim','verify reference and semantic equivalence'
 return 'irreducible-judgment','unreviewed','no exact mechanical evidence mapped','retain; manual review needed'
def units(text):
 # Each non-empty clause or code line; offsets point back to original immutable source.
 # No claim silently dropped. Markdown tables/code are kept as source units.
 for line_no,line in enumerate(text.splitlines(),1):
  if not line.strip():continue
  start=0
  for match in re.finditer(r'[。；](?=\s*[^。；])|(?<=[.!?])\s+(?=[A-Z][a-z])',line):
   end=match.end()
   if line[start:end].strip():yield line_no,start+1,line[start:end].strip()
   start=end
  if line[start:].strip():yield line_no,start+1,line[start:].strip()
inventory=[];ledger=[];summary=collections.Counter()
for path,mode,sha,data,k in records:
 text=data.decode('utf-8',errors='replace');counts=collections.Counter()
 for line,col,claim in units(text):
  c,state,ev,disp=classify(path,k,claim)
  counts[c]+=1;summary[(c,state)]+=1
  ledger.append([path,line,col,hashlib.sha256(claim.encode()).hexdigest(),c,state,ev,disp,claim[:100]])
 inventory.append([path,len(data),sha,mode,k,len(text.splitlines()),sum(counts.values()),counts['restates-code-or-types'],counts['mechanically-enforceable'],counts['irreducible-judgment'],counts['non-instruction']])
def write(name,header,rows):
 with (OUT/name).open('w',encoding='utf-8',newline='') as f:
  w=csv.writer(f);w.writerow(header);w.writerows(rows)
write('inventory.csv',['path','bytes','git_blob','mode','role','lines','units','restates_candidates','mechanical_candidates','judgment_candidates','noninstruction'],inventory)
write('claims.csv',['path','line','column','claim_sha256','classification','review_state','evidence_or_candidate','disposition','excerpt'],ledger)
write('classification-summary.csv',['classification','review_state','units'],[[c,s,n] for (c,s),n in sorted(summary.items())])
print('files',len(inventory),'bytes',sum(row[1] for row in inventory),'units',len(ledger))
for (c,s),n in sorted(summary.items()):print(c,s,n)
