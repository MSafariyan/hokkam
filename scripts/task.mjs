import { read, ready, validate } from './lib.mjs';
const tasks=read('harness/tasks.json'), decisions=read('harness/decisions.json');
const errors=validate(tasks,decisions,read('config/product.json'));
if(errors.length){console.error(errors.join('\n'));process.exit(1);}
const eligible=ready(tasks,decisions);
const mode=process.argv[2];
if(mode==='next'){
  const next=eligible.find(t=>t.status==='in_progress')??eligible[0];
  console.log(next?`Next: ${next.id} — ${next.title} (${next.spec})`:'No eligible task. Inspect pending decisions, blocked tasks and evidence.');
}else if(mode==='status'){
  console.table(tasks.map(t=>({id:t.id,status:t.status,ready:eligible.includes(t),waitingOn:[...t.dependsOn.filter(id=>!tasks.some(d=>d.id===id&&d.status==='done')),...t.decisions.filter(id=>!decisions.some(d=>d.id===id&&d.status==='approved'))].join(', ')})));
}else{console.error('Usage: node scripts/task.mjs next|status');process.exitCode=1;}
console.log('Pending owner gates: '+decisions.filter(d=>d.status==='pending').map(d=>`${d.id} ${d.title}`).join('; '));
