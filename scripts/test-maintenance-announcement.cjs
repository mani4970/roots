/* Offline checks of the actual maintenance notice module and hook. No service calls. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const START = Date.parse("2026-12-08T00:00:00Z");
const END = Date.parse("2026-12-09T10:00:00Z");
function deferred() { let resolve, reject; const promise = new Promise((a,b) => {resolve=a;reject=b;}); return {promise,resolve,reject}; }
function env(options = {}) {
  const storage = options.storage ?? new Map();
  const trace = { reads: [], writes: [], limits: [], listeners: new Map(), nativeListeners: new Map() };
  let now = options.now ?? START + 1_000;
  let read = options.read ?? (async () => false);
  let write = options.write ?? (async () => {});
  let timerIndex = 0;
  const timers = new Map();
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const state = [], effects = [];
  let cursor = 0, dirty = false, mounted = false, user = options.user ?? "account-a", current;
  const shared = {
    Date: Clock, Intl, Number, Math, Map, Promise,
    console: { warn() {}, error() {} },
    setTimeout(fn, delay) { const id=++timerIndex; timers.set(id,{fn,at:now+delay}); return id; },
    clearTimeout(id) { timers.delete(id); },
    window: {
      addEventListener(name,fn) { trace.listeners.set(name,fn); },
      removeEventListener(name,fn) { if(trace.listeners.get(name)===fn) trace.listeners.delete(name); },
    },
    document: {
      visibilityState: "visible",
      addEventListener(name,fn) { trace.listeners.set(name,fn); },
      removeEventListener(name,fn) { if(trace.listeners.get(name)===fn) trace.listeners.delete(name); },
    },
  };
  const storageApi = {
    storageGet(key) { return options.blockStorage ? null : storage.get(key) ?? null; },
    storageSet(key,value) { if(!options.blockStorage) storage.set(key,value); },
    storageRemove(key) { if(!options.blockStorage) storage.delete(key); },
  };
  const campaignApi = {
    getUserCampaignLocalStorageKey(campaign,owner) { return `roots_campaign_seen_${campaign}_${owner}`; },
    loadUserCampaignSeen(client,owner,campaign) { trace.reads.push({client,owner,campaign}); return read(owner); },
    markUserCampaignSeen(client,owner,campaign) { trace.writes.push({client,owner,campaign}); return write(owner); },
  };
  const modules = {};
  function load(name) {
    const exports = {};
    const context = {...shared,exports,require(id) {
      if(id==="@/lib/clientStorage") return storageApi;
      if(id==="@/lib/userCampaignImpressions") return campaignApi;
      if(id==="@/lib/qtDraftSync") return {withQtDraftTimeout(p,ms) {trace.limits.push(ms);return p;}};
      if(id==="@/lib/maintenanceAnnouncement") return modules.notice;
      if(id==="@/lib/supabase") return {createClient:()=>"offline-client"};
      if(id==="@capacitor/core") return {Capacitor:{isNativePlatform:()=>!!options.native,isPluginAvailable:()=>true}};
      if(id==="@capacitor/app") return {App:{addListener:async (name,fn)=>{trace.nativeListeners.set(name,fn);return {remove:async()=>trace.nativeListeners.delete(name)};}}};
      if(id==="react") return {
        useState(initial) {
          const index=cursor++;
          if(!(index in state)) state[index]=typeof initial==="function"?initial():initial;
          return [state[index],value=>{const next=typeof value==="function"?value(state[index]):value;if(!Object.is(next,state[index])) {state[index]=next;dirty=true;}}];
        },
        useEffect(fn,deps) {
          const index=cursor++;
          const previous=effects[index];
          if(!previous||deps.some((value,i)=>!Object.is(value,previous.deps[i]))) {
            previous?.cleanup?.(); effects[index]={deps,fn,pending:true};
          }
        },
      };
      throw Error(`Unexpected dependency ${id}`);
    }};
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root,`lib/${name}.ts`),"utf8"), {
      compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
    }).outputText,context,{filename:name});
    return exports;
  }
  modules.notice=load("maintenanceAnnouncement");
  const hook=load("useMaintenanceAnnouncement");
  function render() {
    cursor=0;dirty=false;current=hook.useMaintenanceAnnouncement(user);
    for(const effect of effects) if(effect?.pending) {effect.pending=false;effect.cleanup=effect.fn();}
  }
  async function settle() {
    for(let i=0;i<16;i++) {await Promise.resolve(); if(mounted&&dirty) render();}
    return current;
  }
  return {
    api:modules.notice,storage,trace,timers,document:shared.document,
    setRead:fn=>{read=fn;},setWrite:fn=>{write=fn;},
    async mount() {mounted=true;render();return settle();},
    async setUser(value) {user=value;render();return settle();},
    current:()=>current,settle,
    async emit(name,event={}) {trace.listeners.get(name)?.(event);return settle();},
    async nativeResume() {trace.nativeListeners.get("appStateChange")?.({isActive:true});return settle();},
    async advance(value) {
      now=value;
      for(const [id,timer] of [...timers]) if(timer.at<=now) {timers.delete(id);timer.fn();}
      return settle();
    },
    unmount() {mounted=false;for(const effect of effects)effect?.cleanup?.();},
  };
}
async function main() {
  const results=[];
  const test=async(name,fn)=>{await fn();results.push(name);};
  await test("Berlin and Seoul display the same fixed maintenance instant",()=>{
    const a=env().api;
    assert.equal(a.getMaintenanceAnnouncementContent("ko","Europe/Berlin").date,"2026년 12월 9일");
    assert.equal(a.getMaintenanceAnnouncementContent("ko","Europe/Berlin").time,"10:00-11:00");
    assert.equal(a.getMaintenanceAnnouncementContent("ko","Asia/Seoul").time,"18:00-19:00");
    assert.equal(a.getMaintenanceAnnouncementContent("ko","UTC").time,"09:00-10:00");
    assert.equal(a.getMaintenanceAnnouncementContent("en","America/New_York").time,"04:00-05:00");
  });
  await test("date ranges remain accurate across local midnight and five languages",()=>{
    const a=env().api, midnight=a.getMaintenanceAnnouncementContent("ko","Pacific/Kiritimati");
    assert.equal(midnight.time,"23:00-00:00");assert.match(midnight.date,/12월 9일.*12월 10일/);
    for(const lang of ["ko","en","de","fr","es"]) {
      const copy=a.getMaintenanceAnnouncementContent(lang,"Europe/Berlin");
      for(const key of ["title","date","time","body","confirm","close"])assert.ok(copy[key]);
    }
    assert.equal(a.getMaintenanceAnnouncementContent("ko").title,"서비스 점검 안내");
    assert.equal(a.getMaintenanceAnnouncementContent("ko").body,"점검 중 앱 사용이 중단됩니다.");
  });
  await test("notice uses fixed UTC boundaries and expires at the exact end",()=>{
    const a=env().api;
    assert.equal(a.isMaintenanceAnnouncementActive(START-1),false);
    assert.equal(a.isMaintenanceAnnouncementActive(START),true);
    assert.equal(a.isMaintenanceAnnouncementActive(END-1),true);
    assert.equal(a.isMaintenanceAnnouncementActive(END),false);
    assert.equal(a.isMaintenanceAnnouncementActive(NaN),false);
  });
  await test("reading and displaying do not acknowledge; Confirm suppresses immediately",async()=>{
    const e=env();await e.mount();assert.equal(e.current().pending,true);assert.equal(e.trace.writes.length,0);
    e.current().acknowledge();await e.settle();assert.equal(e.current().pending,false);
    assert.equal(e.trace.writes.length,1);assert.equal(await e.api.readMaintenanceAnnouncementSeen("client","account-a"),true);
    assert.equal(e.trace.reads.length,1);assert.ok(e.trace.limits.every(ms=>ms===6000));
  });
  await test("failed confirmation remains hidden and reconnect retries just its receipt",async()=>{
    let fail=true;const e=env({write:async()=>{if(fail)throw Error("offline");}});
    await e.mount();e.current().acknowledge();await e.settle();assert.equal(e.current().pending,false);
    assert.ok([...e.storage.keys()].some(key=>key.endsWith("_pending")));
    fail=false;await e.emit("online");assert.equal(e.trace.writes.length,2);
    assert.equal([...e.storage.keys()].some(key=>key.endsWith("_pending")),false);
    assert.equal(e.current().pending,false);
  });
  await test("a persisted confirmation survives a fresh module and retries after restart",async()=>{
    const storage=new Map(),e=env({storage,write:async()=>{throw Error("offline");}});
    await e.mount();e.current().acknowledge();await e.settle();e.unmount();
    const fresh=env({storage});await fresh.mount();assert.equal(fresh.current().pending,false);
    assert.equal(fresh.trace.reads.length,0);assert.equal(fresh.trace.writes.length,1);
  });
  await test("an acknowledgement outbox alone remains a valid local dismissal",async()=>{
    const storage=new Map(),e=env({storage,write:async()=>{throw Error("offline");}});
    await e.mount();e.current().acknowledge();await e.settle();e.unmount();
    for(const key of storage.keys())if(!key.endsWith("_pending"))storage.delete(key);
    const fresh=env({storage});await fresh.mount();assert.equal(fresh.current().pending,false);
    assert.equal(fresh.trace.reads.length,0);assert.equal(fresh.trace.writes.length,1);
  });
  await test("storage restrictions retain in-memory acknowledgement and native retries",async()=>{
    let fail=true;const e=env({blockStorage:true,native:true,write:async()=>{if(fail)throw Error("offline");}});
    await e.mount();e.current().acknowledge();await e.settle();assert.equal(e.storage.size,0);
    assert.equal(e.current().pending,false);fail=false;await e.nativeResume();
    assert.equal(e.trace.writes.length,2);assert.equal(e.current().pending,false);e.unmount();
    assert.equal(e.trace.nativeListeners.size,0);
  });
  await test("late unread response cannot reopen a confirmed popup",async()=>{
    const e=env();await e.mount();const lookup=deferred();e.setRead(()=>lookup.promise);
    // A refresh is in flight while an already visible popup is confirmed.
    void e.emit("online");await e.settle();e.current().acknowledge();await e.settle();
    lookup.resolve(false);await e.settle();assert.equal(e.current().pending,false);
  });
  await test("server confirmation suppresses the notice on a different device",async()=>{
    const e=env({read:async()=>true});await e.mount();assert.equal(e.current().pending,false);
    assert.equal(e.trace.writes.length,0);assert.ok(e.storage.size>0);
  });
  await test("parallel acknowledgement retries share a single pending server write",async()=>{
    const write=deferred(),e=env({write:()=>write.promise});
    const first=e.api.acknowledgeMaintenanceAnnouncement("client","account-a");
    const second=e.api.retryMaintenanceAnnouncementAcknowledgement("client","account-a");
    assert.equal(e.trace.writes.length,1);
    assert.equal(await e.api.readMaintenanceAnnouncementSeen("client","account-a"),true);
    assert.equal(e.trace.reads.length,0);write.resolve();await Promise.all([first,second]);
  });
  await test("account identity and old asynchronous results remain separated",async()=>{
    const old=deferred();const e=env({read:owner=>owner==="account-a"?old.promise:Promise.resolve(false)});
    await e.mount();await e.setUser("account-b");assert.equal(e.current().pending,true);
    e.current().acknowledge();await e.settle();old.resolve(false);await e.settle();
    assert.equal(e.current().pending,false);assert.equal(e.trace.writes[0].owner,"account-b");
    await e.setUser(null);assert.equal(e.current().pending,false);
  });
  await test("mounted Home automatically stops showing after the end",async()=>{
    const e=env({now:END-1000});await e.mount();assert.equal(e.current().pending,true);
    await e.advance(END+1);assert.equal(e.current().pending,false);
    const after=env({now:END});await after.mount();assert.equal(after.trace.reads.length,0);
    assert.equal(after.current().pending,false);
  });
  await test("an already mounted Home starts the notice only at the configured opening",async()=>{
    const e=env({now:START-1000});await e.mount();assert.equal(e.current().pending,false);
    assert.equal(e.trace.reads.length,0);await e.advance(START+1);
    assert.equal(e.current().pending,true);assert.equal(e.trace.reads.length,1);
  });
  await test("hidden lookup at expiry and cleanup never reactivate a stale notice",async()=>{
    const read=deferred();const e=env({now:END-1000,read:()=>read.promise});await e.mount();
    await e.advance(END+1);read.resolve(false);await e.settle();assert.equal(e.current().pending,false);
    e.unmount();assert.equal(e.timers.size,0);assert.equal(e.trace.listeners.size,0);
  });
  await test("lookup failure is optional and retried on foreground",async()=>{
    const e=env({read:async()=>null});await e.mount();assert.equal(e.current().pending,false);
    e.setRead(async()=>false);await e.emit("visibilitychange");assert.equal(e.current().pending,true);
  });
  console.log(JSON.stringify({result:"PASS",groups:results.length,results,live_service_calls:0},null,2));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
