/* Offline PostgreSQL fixture. Uses the same optional PGlite module as test-operations-sql.cjs. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {randomUUID:uuid} = require('node:crypto');
const {PGlite}=require(process.env.OPS_PGLITE_MODULE || '@electric-sql/pglite');
let tests = 0;
const db=new PGlite(), val=async (sql,params=[])=>Object.values((await db.query(sql,params)).rows[0])[0];
const eq=(a,b)=>{assert.deepEqual(a,b); tests++};
const deny=async (call,code='42501')=>{await assert.rejects(call,err=>{if(err.code!==code) throw err;return true});tests++};
const qa=uuid(), qb=uuid(), qc=uuid(), request=uuid();
const notice={ko:{title:'제목',body:'모든 내용을 확인하세요.'}};
const warning=Object.fromEntries(['ko','de','en','fr','es'].map(l=>[l,{title:l+' 경고',body:'첫 문단\n\n둘째 문단'}]));
const sql=fs.readFileSync(__dirname+'/../supabase/202_personal_notices.sql','utf8');
const table='roots_notice_private.notices';
const read=user=>val('select public.get_my_personal_notice($1)',[user]);
const readPrivate=user=>val('select roots_notice_private.get_my_personal_notice($1)',[user]);
const enqueue=(user=qa,key=uuid(),kind='notice',level=null,words=notice)=>val('select roots_notice_private.enqueue($1,$2,$3,$4,$5)',[user,key,kind,level,words===null?null:JSON.stringify(words)]);
const cancel=(u,id)=>val('select roots_notice_private.cancel($1,$2)',[u,id]);
const event=(u,id,name)=>val('select public.record_my_personal_notice($1,$2,$3)',[u,id,name]);
const shown=(u,id)=>event(u,id,'shown'),confirm=(u,id)=>event(u,id,'confirmed');
const row=id=>val('select to_jsonb(n) from '+table+' n where id=$1',[id]);
const admin=()=>db.exec('reset role;');
const auth=async id=>{await db.exec('reset role; set role authenticated;');await val("select set_config('fixture.uid',$1,false)",[id??'']);};
const install=async ()=>{
 const checks=(await db.exec(sql)).at(-1).rows[0];
 eq(Object.values(checks),[true,true,true,true,true]); console.log('install',checks);
};
const no={status:'unavailable'},yes={status:'confirmed'},seen={status:'shown'};
async function run(){
 await db.exec(`
 create role anon;
 create role authenticated;
 create role service_role bypassrls;
 alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
 create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('fixture.uid',true),'')::uuid$$;
 create table auth.users(id uuid primary key default gen_random_uuid());
 insert into auth.users(id) values ('${qa}'),('${qb}'),('${qc}');
 `);
 await install();
 eq(await val('select count(*) from '+table),0);
 const id=await enqueue(qa,request);
 eq(await enqueue(qa,request),id);
 await deny(()=>enqueue(qb,request),'22023');
 await deny(()=>enqueue(qa,request,'warning',1,warning),'22023');
 await deny(()=>enqueue(qa,request,'notice',null,warning),'22023');
 await deny(()=>enqueue(uuid()),'23503');
 await deny(()=>enqueue(null),'23502');
 await deny(()=>enqueue(qa,null),'23502');
 await deny(()=>enqueue(qa,uuid(),'warning',1,null),'23502');
 for(const [kind,level,body] of [
  ['notice',1],['error',null],['warning',null],['warning',4],['warning',0],
  ...[{},[],{ko:null},{en:{}},{fr:{title:'a',body:''}},{ko:{title:'\n\t ',body:'b'}},{it:{title:'a',body:'b'}},
   {ko:{title:'a',body:'b',url:'123'}},{ko:{title:123,body:'b'}},{ko:{title:'a',body:5}},
   {ko:{title:'a',body:null}},{ko:{title:'ab',body:{ko:'b'}}},{en:{title:'a'.repeat(121),body:'b'}},
   {en:{title:'a',body:'b'.repeat(2001)}}].map(s=>['notice',null,s])
 ]) await deny(()=>enqueue(qa,uuid(),kind,level,body),'23514');
 const second=await enqueue(qa,uuid(),'warning',1,warning);
 const other=await enqueue(qb,uuid(),'warning',2,warning);
 const gone=await enqueue(qc,uuid(),'warning',3,{ko:{title:'가'.repeat(120),body:'한'.repeat(2000)}});
 eq(await val('select count(*) from '+table),4);
 await install();
 eq(await val('select count(*) from '+table),4);
 await db.exec('set role anon;');
 for(const op of [()=>read(qa),()=>readPrivate(qa),()=>enqueue(),()=>shown(qa,id),()=>confirm(qa,id),()=>cancel(qa,id),()=>val('select * from '+table)]) await deny(op);
 await auth(null);
 eq(await read(qa),null);eq(await read(null),null);eq(await shown(qa,id),no);
 await auth(qa);
 for(const op of [()=>enqueue(),()=>cancel(qa,id),()=>val('select * from '+table),()=>db.exec('delete from '+table),()=>db.exec('update '+table+' set confirmed_at=now()'),()=>db.exec('insert into '+table+' default values')])await deny(op);
 eq(await read(qa),{id,user_id:qa,kind:'notice',warning_level:null,translations:notice,shown_at:null});
 eq(await read(qa),await readPrivate(qa));
 eq(await read(qb),null);
 eq(await read(null),null);
 eq(await shown(null,id),no);
 eq(await shown(qb,id),no);
 eq(await shown(qa,other),no);
 eq(await shown(qb,other),no);
 eq(await shown(qa,uuid()),no);
 eq(await event(qa,id,'clicked'),no);eq(await event(qa,id,null),no);
 eq(await confirm(qa,id),{status:'not_shown'});
 await admin();
 eq((await row(id)).shown_at,null);eq((await row(id)).confirmed_at,null);
 eq((await row(other)).shown_at,null);
 await auth(qa);
 eq(await shown(qa,id),seen);
 const stored=(await read(qa)).shown_at;assert(stored);tests++;
 eq(await shown(qa,id),seen);
 eq((await read(qa)).shown_at,stored);
 await auth(qb);
 eq(await read(qa),null);eq(await confirm(qa,id),no);eq(await confirm(qb,id),no);
 eq((await read(qb)).id,other);eq(await shown(qb,other),seen);
 await admin();eq(await cancel(qa,other),false);eq(await cancel(qb,other),true);eq(await cancel(qb,other),false);
 const cancelled=await row(other);assert(cancelled.cancelled_at&&cancelled.shown_at);tests++;
 eq(cancelled.confirmed_at,null);
 await auth(qb);eq(await read(qb),null);eq(await confirm(qb,other),no);
 await auth(qa);eq(await confirm(qa,id),yes);eq((await read(qa)).id,second);
 await admin();const accepted=await row(id);assert(accepted.confirmed_at>=accepted.shown_at);tests++;
 await auth(qa);eq(await confirm(qa,id),yes);eq(await shown(qa,id),yes);
 eq(await read(qa),{id:second,user_id:qa,kind:'warning',warning_level:1,translations:warning,shown_at:null});
 await admin();
 eq(await enqueue(qa,request),id);eq(await cancel(qa,id),false);
 eq(await row(id),accepted);eq(await cancel(qa,second),true);
 await auth(qa);eq(await read(qa),null);eq(await shown(qa,second),no);eq(await confirm(qa,second),no);
 await admin();
 const key3=uuid(), same=await Promise.all(Array.from({length:6},()=>enqueue(qa,key3)));
 eq(new Set(same).size,1);const id3=same[0];
 await auth(qa);for (const status of await Promise.all(Array.from({length:6},()=>shown(qa,id3))))eq(status,seen);
 for (const status of await Promise.all(Array.from({length:6},()=>confirm(qa,id3))))eq(status,yes);
 eq(await read(qa),null);
 await admin();eq(await val('select count(*) from '+table+' where confirmed_at is not null'),2);
 await db.query('delete from auth.users where id=$1',[qc]);
 eq(await val('select count(*) from '+table+' where id=$1',[gone]),0);
 await install();eq(await row(id),accepted);eq(await row(other),cancelled);
 console.log('PASS',tests,'assertions');await db.close()
}
run().catch(e=>{console.error(e.message,e.position,e.detail,e.where,e.stack);process.exit(1)});
