import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, dirname, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = fileURLToPath(new URL('../', import.meta.url));
export const read = (file, base=root) => JSON.parse(readFileSync(resolve(base,file),'utf8'));
export const ready = (tasks, decisions) => tasks.filter(t => ['todo','in_progress'].includes(t.status) && t.dependsOn.every(id=>tasks.some(d=>d.id===id&&d.status==='done')) && t.decisions.every(id=>decisions.some(d=>d.id===id&&d.status==='approved')));
export function validate(tasks, decisions, product, base=root) {
  const errors=[]; const fail=s=>errors.push(s);
  const inRepo=p=>{const rel=relative(base,resolve(base,p));return !isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep);};
  const has=p=>typeof p==='string'&&inRepo(p)&&existsSync(resolve(base,p));
  const unique=(list,label)=>{const ids=list.map(x=>x.id);if(new Set(ids).size!==ids.length)fail('duplicate '+label+' ID');return new Set(ids);};
  const ti=unique(tasks,'task'),di=unique(decisions,'decision');
  for(const d of decisions){
    if(!/^D\d{2}$/.test(d.id)||!['pending','approved'].includes(d.status)||!has(d.spec)||!d.proposal?.trim())fail('invalid decision '+d.id);
    if(d.status==='approved'&&(!d.resolution?.trim()||!d.source?.trim()))fail('approved decision lacks owner evidence '+d.id);
  }
  for(const t of tasks){
    if(!/^[A-Z]\d{2}$/.test(t.id)||!['todo','in_progress','blocked','done'].includes(t.status)||!has(t.spec)||!t.title?.trim())fail('invalid task '+t.id);
    if(t.dependsOn.some(x=>!ti.has(x)||x===t.id)||t.decisions.some(x=>!di.has(x)))fail('invalid dependency '+t.id);
    if(['done','in_progress'].includes(t.status)){
      if(t.dependsOn.some(x=>!tasks.some(y=>y.id===x&&y.status==='done'))||t.decisions.some(x=>!decisions.some(y=>y.id===x&&y.status==='approved')))fail('task progressed before gates '+t.id);
    }
    if(['done','blocked'].includes(t.status)){
      const p=`harness/evidence/${t.id}.md`;
      if(!has(p)||readFileSync(resolve(base,p),'utf8').trim().length<80)fail('missing evidence '+t.id);
    }
  }
  const visiting=new Set(),visited=new Set();
  function dfs(id){if(visiting.has(id)){fail('cycle '+id);return;}if(visited.has(id))return;visiting.add(id);for(const d of tasks.find(t=>t.id===id)?.dependsOn??[])dfs(d);visiting.delete(id);visited.add(id);}
  for(const t of tasks)dfs(t.id);
  const expected={name:'HOKKAM',nameFa:'حکام',playersPerMatch:4,teamSize:2,welcomeCoins:100,dailyRewardCoins:15,firstDailyClaimDelaySeconds:86400,dailyRewardIntervalSeconds:86400,dailyRewardMode:'manual_claim_no_accumulation',tableEntryCoins:[5,10,25,50,100],tableFeeCoins:0,payout:'equal_winning_team',realMoney:false,cashOut:false,directTransfers:false};
  for(const [k,v] of Object.entries(expected))if(JSON.stringify(product[k])!==JSON.stringify(v))fail('approved product constant changed: '+k+' (requires explicit owner decision and updated guard)');
  return errors;
}
export function checkLinks(base=root){
  const errors=[];
  function walk(dir){for(const e of readdirSync(dir,{withFileTypes:true})){if(['.git','node_modules','dist','coverage','playwright-report','test-results'].includes(e.name))continue;const p=resolve(dir,e.name);if(e.isDirectory())walk(p);else if(e.name.endsWith('.md')){
    const source=readFileSync(p,'utf8').replace(/```[\s\S]*?```/g,'');
    for(const m of source.matchAll(/\[[^\]\n]+\]\(([^)\s]+)\)/g)){const link=m[1];if(/^(https?:|mailto:|#)/.test(link))continue;const target=resolve(dirname(p),link.split('#')[0]);if(!existsSync(target))errors.push(`${relative(base,p)}: missing link ${link}`);}
  }}}
  walk(base);return errors;
}
