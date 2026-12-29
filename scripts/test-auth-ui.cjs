const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const transpile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const m={exports:{}};vm.runInNewContext(transpile(fs.readFileSync('lib/authErrorCopy.ts','utf8')),{module:m,exports:m.exports,navigator:{onLine:true}});const notice=m.exports.authErrorNotice;
function handler(page,name){const source=fs.readFileSync(`app/${page}/page.tsx`,'utf8'),tree=ts.createSourceFile('page.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let fn;function visit(n){if(ts.isFunctionDeclaration(n)&&n.name?.text===name)fn=n;ts.forEachChild(n,visit);}visit(tree);assert.ok(fn);return transpile(fn.getText(tree));}
function setup(page,response){const state={loading:false,calls:0,error:'',routes:[]};const context={console:{error(){}},email:'fixture@example.invalid',password:'fixture-password',useMacFields:false,nickname:'fixture',signupMailRedirect:lang=>'https://www.christian-roots.com/auth/email?lang='+lang,rememberSignup:(id,next)=>{state.signup={id,next};},setEmail:e=>{state.address=e;},setPending:p=>{state.pending=p;},setUnconfirmed:e=>{state.unconfirmed=e;},lang:'ko',passwordRequestBusy:{current:false},resetLoading:false,oauthLoading:null,noticeKey:{current:''},startObservation:()=>null,setLoading:v=>state.loading=v,setError:v=>state.error=v,setResetMessage(){},authErrorNotice:notice,observeAuthRequest:(_f,run)=>run(),createClient:()=>({auth:{signInWithPassword:async credentials=>{state.calls++;return response(credentials);},signUp:async options=>{state.calls++;return response(options);}}}),setPreferredLang:async()=>{},saveLangLocally:()=>1,saveProfilePreferences:async()=>{},document:{documentElement:{dataset:{}},activeElement:null},HTMLElement:class{},router:{push:v=>state.routes.push(v),refresh(){}},getSafeRedirectFromLocation:()=>'/'};vm.createContext(context);const name=page==='login'?'handleLogin':'handleSignup';vm.runInContext(handler(page,name),context);return{state,context,run:()=>context[name]()};}
let checks=0;async function check(name,run){await run();checks++;console.log('PASS '+name);}
(async()=>{
 await check('credential/duplicate/rate/server/network errors have distinct safe notices in five languages',async()=>{for(const [error,key] of [[{code:'invalid_credentials'},'auth_credentials'],[{code:'user_already_exists'},'auth_duplicate'],[{status:429},'auth_rate'],[{status:503},'auth_unavailable'],[{name:'AuthRetryableFetchError'},'auth_network'],[{code:'__proto__',message:'PRIVATE'},'auth_generic']])for(const lang of ['ko','en','de','fr','es']){const n=notice(error,lang);assert.equal(n.key,key);assert.ok(n.text.length>10);assert.ok(!n.text.includes('PRIVATE'));}});
 await check('login returned error releases the loading state with the correct notice',async()=>{const h=setup('login',async()=>({error:{code:'invalid_credentials'}}));await h.run();assert.equal(h.state.loading,false);assert.equal(h.context.noticeKey.current,'auth_credentials');assert.equal(h.state.routes.length,0);});
 await check('thrown login request releases the lock instead of leaving a stuck form',async()=>{const h=setup('login',async()=>{throw {name:'AuthRetryableFetchError'};});await h.run();assert.equal(h.state.loading,false);assert.equal(h.context.passwordRequestBusy.current,false);assert.equal(h.context.noticeKey.current,'auth_network');});
 await check('rapid Enter/click sends one password request',async()=>{let release;const h=setup('login',()=>new Promise(r=>release=r));const first=h.run();await h.run();assert.equal(h.state.calls,1);release({error:null});await first;assert.deepEqual(h.state.routes,['/']);});
 await check('installed Mac login reads current field values, including filled or cleared fields',async()=>{
   const freshEmail='filled@example.invalid',freshPassword='input-fixture';
   let submitted;
   const h=setup('login',async credentials=>{submitted=credentials;return {error:null};});
   Object.assign(h.context,{useMacFields:true,emailField:{current:{value:freshEmail}},passwordField:{current:{value:''}}});
   await h.run();
   assert.equal(h.state.calls,0);
   h.context.passwordField.current.value=freshPassword;
   await h.run();
   assert.equal(h.state.calls,1);
   assert.equal(submitted.email,freshEmail);
   assert.equal(submitted.password,freshPassword);
 });
 await check('duplicate signup is explained and remains retryable',async()=>{const h=setup('signup',async()=>({data:{user:null},error:{code:'user_already_exists'}}));await h.run();assert.equal(h.context.noticeKey.current,'auth_duplicate');assert.equal(h.state.loading,false);await h.run();assert.equal(h.state.calls,2);});
 await check('unconfirmed signup never navigates or synchronizes a session',async()=>{
   let opts;const h=setup('signup',async value=>{opts=value;return {data:{user:{id:'new',identities:[{}]},session:null},error:null};});
   h.context.setPreferredLang=()=>assert.fail('must not sync while pending');
   await h.run();assert.equal(h.state.error,'');assert.equal(h.state.routes.length,0);
   assert.equal(h.state.pending.address,h.context.email);assert.equal(h.state.signup.id,'new');
   assert.equal(opts.options.emailRedirectTo,'https://www.christian-roots.com/auth/email?lang=ko');
   assert.equal(opts.options.data.name,'fixture');assert.equal(JSON.stringify(h.state).includes('fixture-password'),false);
 });
 await check('immediate signup session is still routed as before',async()=>{
   const h=setup('signup',async()=>({data:{session:{user:{id:'new'}},user:{id:'new'}},error:null}));
   await h.run();assert.deepEqual(h.state.routes,['/']);assert.equal(h.state.pending,undefined);
 });
 await check('masked duplicate signup never claims an email was sent',async()=>{
   const h=setup('signup',async()=>({data:{user:{id:'masked',identities:[]},session:null},error:null}));
   await h.run();assert.equal(h.context.noticeKey.current,'auth_duplicate');assert.equal(h.state.pending,undefined);assert.equal(h.state.routes.length,0);
 });
 await check('only the exact unconfirmed login failure offers signup resend',async()=>{
   for (const code of ['email_not_confirmed','invalid_credentials','user_banned']) {
     const h=setup('login',async()=>({error:{code}}));await h.run();
     assert.equal(h.state.unconfirmed,code==='email_not_confirmed'?h.context.email:undefined);assert.equal(h.state.routes.length,0);
   }
 });
 console.log(`${checks} auth UI checks passed.`);
})().catch(e=>{console.error(e);process.exitCode=1;});
