/* Offline regression checks compile and execute the real MainActivity and status
 * bar plugin with small Android/Capacitor test doubles. They do not emulate a
 * device or make requests. Run: node scripts/test-android-connection-recovery.cjs
 * Requires a JDK (Android Studio's bundled JDK is supported).
 * ROOTS_ANDROID_RECOVERY_TEST_ROOT can target the untouched safe-ZIP copy.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(process.env.ROOTS_ANDROID_RECOVERY_TEST_ROOT || path.join(__dirname, '..'));
const ACTIVITY = path.join(ROOT, 'android/app/src/main/java/com/rootspuce/app/MainActivity.java');
const STATUS_PLUGIN = path.join(ROOT, 'android/app/src/main/java/com/rootspuce/app/RootsStatusBarPlugin.java');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'roots-android-recovery-'));
function executable(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  return !result.error && result.status === 0;
}
function javaTools() {
  const homes = [process.env.JAVA_HOME,
    '/Applications/Android Studio.app/Contents/jbr/Contents/Home',
    '/Applications/Android Studio.app/Contents/jbr',
  ].filter(Boolean);
  const javaCandidates = [process.env.JAVA, ...homes.map(home => path.join(home, 'bin/java')), 'java'].filter(Boolean);
  const java = javaCandidates.find(command => executable(command, ['-version']));
  if (!java) throw Error('A JDK is required. Install/open Android Studio or set JAVA_HOME to its bundled JDK.');
  const compilerCandidates = [process.env.JAVAC, ...homes.map(home => path.join(home, 'bin/javac')), 'javac'].filter(Boolean);
  const javac = compilerCandidates.find(command => executable(command, ['-version']));
  if (javac) return { java, compiler: javac, compilerArgs: [] };
  if (executable(java, ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-version']))
    return { java, compiler: java, compilerArgs: ['-m', 'jdk.compiler/com.sun.tools.javac.Main'] };
  throw Error('Java is available, but its compiler is missing. Set JAVA_HOME to a complete JDK (for example Android Studio jbr).');
}
const files = {
  'android/R.java': `package android; public final class R { public static final class id { public static final int content=1; } }`,
  'android/content/Context.java': `package android.content;
    public class Context { public static final String CONNECTIVITY_SERVICE="connectivity",UI_MODE_SERVICE="uimode";
      public android.net.ConnectivityManager testConnectivity=new android.net.ConnectivityManager();
      private final android.content.res.Resources resources=new android.content.res.Resources();
      public Object getSystemService(String key){return CONNECTIVITY_SERVICE.equals(key)?testConnectivity:null;}
      public android.content.res.Resources getResources(){return resources;}
    }`,
  'android/content/res/Resources.java': `package android.content.res;
    public class Resources { public Configuration getConfiguration(){return new Configuration();}
      public android.util.DisplayMetrics getDisplayMetrics(){return new android.util.DisplayMetrics();} }`,
  'android/content/res/Configuration.java': `package android.content.res;
    public class Configuration { public java.util.Locale locale=java.util.Locale.ENGLISH;
      public android.os.LocaleList getLocales(){return new android.os.LocaleList();} }`,
  'android/app/UiModeManager.java': `package android.app; public class UiModeManager {public static final int MODE_NIGHT_YES=2,MODE_NIGHT_NO=1;public void setApplicationNightMode(int n){}}`,
  'android/util/DisplayMetrics.java': `package android.util; public class DisplayMetrics { public float density=1f; }`,
  'android/graphics/Color.java': `package android.graphics; public class Color { public static final int WHITE=-1;
    public static int rgb(int r,int g,int b){return (r<<16)|(g<<8)|b;}public static int parseColor(String s){return Integer.parseInt(s.substring(1),16);} }`,
  'android/graphics/Typeface.java': `package android.graphics; public class Typeface { public static final Typeface DEFAULT=new Typeface(); public static final int BOLD=1; }`,
  'android/net/Network.java': `package android.net; public class Network { }`,
  'android/net/NetworkCapabilities.java': `package android.net;
    public class NetworkCapabilities { public static final int NET_CAPABILITY_INTERNET=12,NET_CAPABILITY_VALIDATED=16;
      public final boolean internet,validated; public NetworkCapabilities(boolean i,boolean v){internet=i;validated=v;}
      public boolean hasCapability(int c){return c==NET_CAPABILITY_INTERNET?internet:c==NET_CAPABILITY_VALIDATED&&validated;}
    }`,
  'android/net/NetworkRequest.java': `package android.net; public class NetworkRequest { public static class Builder {
    public Builder addCapability(int c){return this;} public NetworkRequest build(){return new NetworkRequest();} } }`,
  'android/net/ConnectivityManager.java': `package android.net;
    public class ConnectivityManager {
      public boolean active=true,internet=true,validated=true; public final Network network=new Network();
      public NetworkCallback callback; public int registerCalls,unregisterCalls;
      public Network getActiveNetwork(){return active?network:null;}
      public NetworkCapabilities getNetworkCapabilities(Network n){return n==null?null:new NetworkCapabilities(internet,validated);}
      public void registerNetworkCallback(NetworkRequest r,NetworkCallback c){callback=c;registerCalls++;}
      public void registerDefaultNetworkCallback(NetworkCallback c){callback=c;registerCalls++;}
      public void registerDefaultNetworkCallback(NetworkCallback c,android.os.Handler h){registerDefaultNetworkCallback(c);}
      public void unregisterNetworkCallback(NetworkCallback c){unregisterCalls++;if(callback==c)callback=null;}
      public void changed(){if(callback!=null)callback.onCapabilitiesChanged(network,getNetworkCapabilities(network));}
      public void available(){if(callback!=null)callback.onAvailable(network);}
      public void lost(){if(callback!=null)callback.onLost(network);}
      public static class NetworkCallback {
        public void onAvailable(Network n){} public void onLost(Network n){}
        public void onCapabilitiesChanged(Network n,NetworkCapabilities c){}
      }
    }`,
  'android/net/Uri.java': `package android.net; public class Uri { private final java.net.URI value;
    private Uri(String s){java.net.URI v;try{v=new java.net.URI(s);}catch(Exception e){v=null;}value=v;}
    public static Uri parse(String s){return new Uri(s);} public String getScheme(){return value==null?null:value.getScheme();}
    public String getHost(){return value==null?null:value.getHost();} public int getPort(){return value==null?-1:value.getPort();}
  }`,
  'android/os/Bundle.java': `package android.os; public class Bundle { }`,
  'android/os/Build.java': `package android.os; public class Build { public static class VERSION { public static int SDK_INT=36; } public static class VERSION_CODES { public static final int N=24,S=31,VANILLA_ICE_CREAM=35; } }`,
  'android/os/LocaleList.java': `package android.os; public class LocaleList { public boolean isEmpty(){return false;} public java.util.Locale get(int i){return java.util.Locale.ENGLISH;} }`,
  'android/os/Looper.java': `package android.os; public class Looper { private static final Looper MAIN=new Looper(); public static Looper getMainLooper(){return MAIN;} public static Looper myLooper(){return MAIN;} }`,
  'android/os/SystemClock.java': `package android.os; public class SystemClock { public static long uptimeMillis(){return TestScheduler.now;} public static long elapsedRealtime(){return TestScheduler.now;} }`,
  'android/os/Handler.java': `package android.os; public class Handler {
    public Handler(){} public Handler(Looper l){} public boolean post(Runnable r){return TestScheduler.post(this,r,0);}
    public boolean postDelayed(Runnable r,long delay){return TestScheduler.post(this,r,delay);}
    public void removeCallbacks(Runnable r){TestScheduler.remove(this,r);}
    public void removeCallbacksAndMessages(Object token){TestScheduler.removeAll(this);}
  }`,
  'android/os/TestScheduler.java': `package android.os; import java.util.*;
    public final class TestScheduler {
      public static long now; private static long next; public static int executed;
      private static final List<Job> jobs=new ArrayList<Job>();
      private static class Job { Object owner;Runnable run;long time,id;Job(Object o,Runnable r,long t){owner=o;run=r;time=t;id=next++;} }
      public static boolean post(Object owner,Runnable r,long delay){jobs.add(new Job(owner,r,now+Math.max(0,delay)));return true;}
      public static void remove(Object owner,Runnable r){jobs.removeIf(j->j.owner==owner&&j.run==r);}
      public static void removeAll(Object owner){jobs.removeIf(j->j.owner==owner);}
      public static int pending(){return jobs.size();}
      public static void reset(){jobs.clear();now=0;next=0;executed=0;}
      public static void advance(long delta){long end=now+delta;int steps=0;while(true){
        Job first=null;for(Job j:jobs)if(j.time<=end&&(first==null||j.time<first.time||(j.time==first.time&&j.id<first.id)))first=j;
        if(first==null)break;if(++steps>1000)throw new AssertionError("Unbounded/polling scheduler work");
        jobs.remove(first);now=first.time;executed++;first.run.run();
      }now=end;}
    }`,
  'android/view/Gravity.java': `package android.view; public class Gravity { public static final int CENTER_HORIZONTAL=1,CENTER=2,TOP=3; }`,
  'android/view/Window.java': `package android.view; public class Window {public void setStatusBarColor(int color){}}`,
  'android/view/View.java': `package android.view;
    public class View { public static final int IMPORTANT_FOR_ACCESSIBILITY_NO=2;private ViewGroup parent;private Object tag;private ViewGroup.LayoutParams layoutParams=new ViewGroup.LayoutParams(0,0);public View(android.content.Context c){} public View(){}
      public ViewGroup getParent(){return parent;} public void testSetParent(ViewGroup p){parent=p;}
      public void setBackgroundColor(int c){} public void setBackground(Object d){} public void setClickable(boolean v){}
      public void setFocusable(boolean v){} public void setPadding(int a,int b,int c,int d){}
      public void setTag(Object t){tag=t;}public Object getTag(){return tag;}public void setImportantForAccessibility(int v){}public void bringToFront(){}
      public View findViewWithTag(Object t){return java.util.Objects.equals(tag,t)?this:null;}
      public ViewGroup.LayoutParams getLayoutParams(){return layoutParams;}public void setLayoutParams(ViewGroup.LayoutParams p){layoutParams=p;}
      public boolean postDelayed(Runnable r,long delay){return android.os.TestScheduler.post(this,r,delay);}
      public boolean post(Runnable r){return android.os.TestScheduler.post(this,r,0);}
      public boolean removeCallbacks(Runnable r){android.os.TestScheduler.remove(this,r);return true;}
      public ViewPropertyAnimator animate(){return new ViewPropertyAnimator();}
      public interface OnClickListener { void onClick(View v); }
    }`,
  'android/view/ViewPropertyAnimator.java': `package android.view; public class ViewPropertyAnimator {
    private Runnable end; public ViewPropertyAnimator scaleX(float f){return this;}public ViewPropertyAnimator scaleY(float f){return this;}
    public ViewPropertyAnimator setDuration(long n){return this;}public ViewPropertyAnimator withEndAction(Runnable r){end=r;return this;}
    public void start(){if(end!=null)end.run();} public void cancel(){}
  }`,
  'android/view/ViewGroup.java': `package android.view; import java.util.*; public class ViewGroup extends View {
    private final List<View> children=new ArrayList<View>(); public ViewGroup(android.content.Context c){super(c);}public ViewGroup(){super();}
    public void addView(View v){children.add(v);v.testSetParent(this);}public void addView(View v,LayoutParams p){v.setLayoutParams(p);addView(v);}
    public void removeView(View v){children.remove(v);v.testSetParent(null);}public int getChildCount(){return children.size();}
    public View getChildAt(int i){return children.get(i);}
    @Override public View findViewWithTag(Object t){View match=super.findViewWithTag(t);if(match!=null)return match;for(View child:children){match=child.findViewWithTag(t);if(match!=null)return match;}return null;}
    public static class LayoutParams { public static final int MATCH_PARENT=-1,WRAP_CONTENT=-2;
      public int width,height; public LayoutParams(int w,int h){width=w;height=h;} }
  }`,
  'android/widget/FrameLayout.java': `package android.widget; public class FrameLayout extends android.view.ViewGroup {
    public FrameLayout(android.content.Context c){super(c);} public static class LayoutParams extends android.view.ViewGroup.LayoutParams {
      public int gravity,leftMargin,rightMargin;public LayoutParams(int w,int h){super(w,h);}public LayoutParams(int w,int h,int g){super(w,h);gravity=g;} }
  }`,
  'android/widget/LinearLayout.java': `package android.widget; public class LinearLayout extends android.view.ViewGroup {
    public static final int VERTICAL=1;public LinearLayout(android.content.Context c){super(c);}public void setOrientation(int n){}public void setGravity(int n){}
    public static class LayoutParams extends android.view.ViewGroup.LayoutParams { public int topMargin,bottomMargin;public LayoutParams(int w,int h){super(w,h);} }
  }`,
  'android/widget/TextView.java': `package android.widget; public class TextView extends android.view.View {
    public TextView(android.content.Context c){super(c);}public void setText(String s){}public void setTextColor(int c){}public void setTextSize(float s){}
    public void setTypeface(android.graphics.Typeface t,int s){}public void setGravity(int n){}public void setIncludeFontPadding(boolean v){}public void setLineSpacing(float a,float b){}
  }`,
  'android/widget/Button.java': `package android.widget; public class Button extends TextView {
    public Button(android.content.Context c){super(c);}public void setAllCaps(boolean v){}private OnClickListener listener;
    public void setOnClickListener(OnClickListener l){listener=l;}public void performClick(){if(listener!=null)listener.onClick(this);}
  }`,
  'android/widget/ImageView.java': `package android.widget; public class ImageView extends android.view.View {
    public ImageView(android.content.Context c){super(c);}public void setImageResource(int n){}public void setContentDescription(String s){}public void setAdjustViewBounds(boolean v){}
  }`,
  'android/webkit/ValueCallback.java': `package android.webkit; public interface ValueCallback<T> { void onReceiveValue(T value); }`,
  'android/webkit/WebView.java': `package android.webkit; import java.util.*;
    public class WebView extends android.view.View {
      public static final int COLD=0,APP=1,EDITOR=2,UNKNOWN=3;
      public String url="https://www.christian-roots.com/";public int mode=APP,progress=100,loadCount,queryCount,noticeCount;
      public boolean defer;public final List<Pending> pending=new ArrayList<Pending>();public final List<String> queries=new ArrayList<String>();
      public final List<String> loadedUrls=new ArrayList<String>();
      public static final class Pending {public ValueCallback<String> callback;public String value;Pending(ValueCallback<String> c,String v){callback=c;value=v;}}
      public WebView(android.content.Context c){super(c);}public String getUrl(){return url;}public int getProgress(){return progress;}
      public void loadUrl(String value){url=value;loadedUrls.add(value);loadCount++;mode=COLD;progress=0;}
      public void evaluateJavascript(String script,ValueCallback<String> callback){
        if(callback==null){if(script.contains("roots-qt-connectivity"))noticeCount++;return;}
        queryCount++;queries.add(script);
        boolean multiState=script.contains("data-native-app")||script.contains("data-native-platform");
        boolean navigation=script.contains("window.location.href=");
        String value;
        if(mode==UNKNOWN)value="null";
        else if(navigation){value=mode==EDITOR?"\\\"editor\\\"":mode==APP?"\\\"app\\\"":"\\\"loading\\\"";if(mode==COLD)loadUrl("https://www.christian-roots.com");}
        else value=multiState?(mode==EDITOR?"\\\"editor\\\"":mode==APP?"\\\"app\\\"":"\\\"cold\\\""):(mode==EDITOR?"true":"false");
        if(defer)pending.add(new Pending(callback,value));else callback.onReceiveValue(value);
      }
      public void replyFirst(){if(pending.isEmpty())throw new AssertionError("No pending JavaScript callback");Pending p=pending.remove(0);p.callback.onReceiveValue(p.value);}
      public void replyAll(){int count=0;while(!pending.isEmpty()){if(++count>100)throw new AssertionError("Unbounded JavaScript queries");replyFirst();}}
    }`,
  'androidx/annotation/NonNull.java': `package androidx.annotation; public @interface NonNull { }`,
  'androidx/core/content/ContextCompat.java': `package androidx.core.content; public class ContextCompat {public static Object getDrawable(android.content.Context c,int id){return new Object();}}`,
  'androidx/core/graphics/Insets.java': `package androidx.core.graphics; public class Insets {public int top=24;}`,
  'androidx/core/view/WindowInsetsCompat.java': `package androidx.core.view; public class WindowInsetsCompat {public androidx.core.graphics.Insets getInsets(int n){return new androidx.core.graphics.Insets();}public static class Type {public static int statusBars(){return 1;}public static int displayCutout(){return 2;}}}`,
  'androidx/core/view/ViewCompat.java': `package androidx.core.view; public class ViewCompat {
    public interface OnApplyWindowInsetsListener {WindowInsetsCompat onApplyWindowInsets(android.view.View v,WindowInsetsCompat i);}
    public static void requestApplyInsets(android.view.View v){}public static WindowInsetsCompat getRootWindowInsets(android.view.View v){return new WindowInsetsCompat();}
    public static void setOnApplyWindowInsetsListener(android.view.View v,OnApplyWindowInsetsListener l){}
  }`,
  'android/util/Log.java': `package android.util; public class Log { public static int w(String tag,String message,Throwable cause){return 0;} }`,
  'org/json/JSONException.java': `package org.json; public class JSONException extends Exception {}`,
  'org/json/JSONObject.java': `package org.json;
    public class JSONObject {
      public String mode="css";
      public JSONObject put(String key,Object value) throws JSONException {
        if(!"insetsHandling".equals(key))throw new AssertionError("Unexpected plugin change: "+key);
        mode=(String)value; return this;
      }
    }`,
  'com/getcapacitor/CapConfig.java': `package com.getcapacitor;
    public class CapConfig {
      private final PluginConfig bars=new PluginConfig();
      public static CapConfig loadDefault(android.content.Context c){return new CapConfig();}
      public PluginConfig getPluginConfiguration(String id){
        if(!"SystemBars".equals(id))throw new AssertionError("Unexpected plugin: "+id);
        return bars;
      }
      public static class PluginConfig {
        private final org.json.JSONObject json=new org.json.JSONObject();
        public org.json.JSONObject getConfigJSON(){return json;}
      }
    }`,
  'com/getcapacitor/BridgeActivity.java': `package com.getcapacitor;
    public class BridgeActivity extends android.content.Context {
      public final android.widget.FrameLayout testRoot=new android.widget.FrameLayout(this);public boolean finishing,destroyed;
      protected CapConfig config;
      public String testInsetsAtBridgeInit;
      protected void onCreate(android.os.Bundle b){
        testInsetsAtBridgeInit=config==null?"default":config.getPluginConfiguration("SystemBars").getConfigJSON().mode;
      }
      public void onResume(){}public void onPause(){}public void onStop(){}
      public void onDestroy(){destroyed=true;}public boolean isFinishing(){return finishing;}public boolean isDestroyed(){return destroyed;}
      public void registerPlugin(Class<?> c){}public void runOnUiThread(Runnable r){r.run();}
      public android.view.Window getWindow(){return new android.view.Window();}
      @SuppressWarnings("unchecked") public <T extends android.view.View>T findViewById(int id){return (T)testRoot;}
    }`,
  'com/getcapacitor/Bridge.java': `package com.getcapacitor;public class Bridge {public void executeOnMainThread(Runnable r){r.run();}}`,
  'com/getcapacitor/Plugin.java': `package com.getcapacitor;public class Plugin {public BridgeActivity testActivity;public BridgeActivity getActivity(){return testActivity;}public android.content.Context getContext(){return testActivity;}public Bridge getBridge(){return new Bridge();}}`,
  'com/getcapacitor/PluginCall.java': `package com.getcapacitor;public class PluginCall {public String color="#f8f4ec",error;public boolean resolved;public String getString(String key){return color;}public void reject(String s){error=s;}public void resolve(){resolved=true;}}`,
  'com/getcapacitor/PluginMethod.java': `package com.getcapacitor;public @interface PluginMethod{}`,
  'com/getcapacitor/annotation/CapacitorPlugin.java': `package com.getcapacitor.annotation;public @interface CapacitorPlugin {String name();}`,
  'com/rootspuce/app/RootsWordCardExportPlugin.java': `package com.rootspuce.app; public class RootsWordCardExportPlugin { }`,
  'com/rootspuce/app/R.java': `package com.rootspuce.app; public class R {public static class drawable {public static final int offline_card_background=1,roots_offline_logo=2,offline_retry_button_background=3;}}`,
};

function write(relative, text) {
  const file = path.join(TMP, 'src', relative);
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file;
}
function run() {
  try {
    const tools = javaTools();
    const sources = Object.entries(files).map(([name, text]) => write(name, text));
    sources.push(write('com/rootspuce/app/MainActivity.java', fs.readFileSync(ACTIVITY, 'utf8')));
    sources.push(write('com/rootspuce/app/RootsStatusBarPlugin.java', fs.readFileSync(STATUS_PLUGIN, 'utf8')));
    sources.push(write('com/rootspuce/app/RecoveryHarness.java', HARNESS));
    const classes = path.join(TMP, 'classes'); fs.mkdirSync(classes);
    const compiled = spawnSync(tools.compiler, [...tools.compilerArgs, '-encoding', 'UTF-8', '-source', '8', '-target', '8', '-d', classes, ...sources], { encoding: 'utf8' });
    if (compiled.error || compiled.status !== 0) throw Error(`Actual MainActivity did not compile against the test SDK:\n${compiled.error || ''}${compiled.stdout || ''}${compiled.stderr || ''}`);
    const result = spawnSync(tools.java, ['-cp', classes, 'com.rootspuce.app.RecoveryHarness'], { encoding: 'utf8' });
    const output = `${result.stdout || ''}${result.stderr || ''}`;
    if (result.error || result.status !== 0) throw Error(`Actual MainActivity recovery checks failed:\n${result.error || ''}${output}`);
    const app = { 'data-native-app': 'true', 'data-native-platform': 'android' };
    const scenarios = [
      ['editor', { ...app, 'data-roots-editor-ready': 'true' }, null, 'editor'],
      ['app', app, null, 'app'],
      ['cold', {}, null, 'cold'],
      ['wrong platform', { ...app, 'data-native-platform': 'ios' }, null, 'cold'],
      ['route error', app, 'roots-error-title', 'cold'],
      ['global error', app, 'roots-global-error-title', 'cold'],
      ['editor takes priority', { ...app, 'data-roots-editor-ready': 'true' }, 'roots-error-title', 'editor'],
    ];
    let checkedScript = false, checkedRetry = false, scriptCases = 0;
    function browserContext(attrs, errorId, href = 'https://www.christian-roots.com/') {
      const current = new URL(href), navigations = [];
      const location = {};
      // Location exposes these URL components; username/password belong to URL.
      for (const component of ['origin', 'protocol', 'host', 'hostname', 'port', 'pathname', 'search', 'hash'])
        Object.defineProperty(location, component, { get: () => current[component] });
      Object.defineProperty(location, 'href', { get: () => current.href, set: target => navigations.push(target) });
      const document = { readyState: 'complete', body: {},
        documentElement: { getAttribute: name => attrs[name] ?? null },
        getElementById: name => errorId === name ? {} : null,
      };
      return { context: { document, window: { location }, URL }, navigations };
    }
    for (const line of (result.stdout || '').split('\n')) {
      const readiness = line.startsWith('SCRIPT\t'), retry = line.startsWith('RETRY_SCRIPT\t');
      if (!readiness && !retry) continue;
      const script = Buffer.from(line.slice(readiness ? 7 : 13), 'base64').toString('utf8');
      for (const [mode, attrs, errorId, state] of scenarios) {
        const { context, navigations } = browserContext(attrs, errorId);
        const actual = vm.runInNewContext(script, context, { timeout: 1000 });
        assert.equal(actual, retry && state === 'cold' ? 'loading' : state, `Actual ${retry ? 'guarded retry' : 'readiness'} JavaScript: ${mode}`);
        assert.deepEqual(navigations, retry && state === 'cold' ? ['https://www.christian-roots.com'] : [], `Navigation side effects: ${mode}`);
        scriptCases++;
      }
      if (retry) {
        for (const href of ['https://unrelated.example/', 'https://www.christian-roots.com.evil.example/',
          'http://www.christian-roots.com/', 'https://attacker@www.christian-roots.com/',
          'https://attacker:secret@www.christian-roots.com/', 'https://www.christian-roots.com:444/']) {
          for (const attrs of [{}, app]) {
            const { context, navigations } = browserContext(attrs, null, href);
            assert.equal(vm.runInNewContext(script, context, { timeout: 1000 }), null, `A changed foreign URL must be unknown: ${href}`);
            assert.deepEqual(navigations, [], `A changed foreign URL must never navigate: ${href}`);
            scriptCases++;
          }
        }
        for (const href of ['https://christian-roots.com/qt', 'https://www.christian-roots.com:443/community']) {
          const { context, navigations } = browserContext(app, null, href);
          assert.equal(vm.runInNewContext(script, context, { timeout: 1000 }), 'app', `Trusted Roots URL must retain the app: ${href}`);
          assert.deepEqual(navigations, []);
          scriptCases++;
        }
      }
      if (readiness) checkedScript = true;
      if (retry) checkedRetry = true;
    }
    assert(checkedScript, 'The native document query was exercised and its exact JavaScript verified');
    assert(checkedRetry, 'The exact atomic retry navigation JavaScript was verified');
    console.log((result.stdout || '').split('\n').filter(line => !line.startsWith('SCRIPT\t') && !line.startsWith('RETRY_SCRIPT\t')).join('\n').trim());
    console.log(`PASS actual readiness and atomic retry JavaScript: ${scriptCases} DOM/URL cases, including error pages, editor priority and changed origins.`);
    console.log('Android/Capacitor APIs are test doubles; this is not a device or signed-AAB test. No network or production writes.');
  } finally { fs.rmSync(TMP, { recursive: true, force: true }); }
}

const HARNESS = `
package com.rootspuce.app;
import java.lang.reflect.*;
import java.util.*;
import android.net.*;
import android.os.*;
import android.webkit.WebView;
public class RecoveryHarness {
  private static int passed,failed; private static final List<String> failures=new ArrayList<String>();private static String capturedScript;
  private static void test(String name,Runnable action){try{TestScheduler.reset();action.run();passed++;}catch(Throwable e){failed++;failures.add(name+": "+e);e.printStackTrace();}}
  private static void check(boolean value,String message){if(!value)throw new AssertionError(message);}
  private static Object field(Object target,String name){try{Field f=target.getClass().getDeclaredField(name);f.setAccessible(true);return f.get(target);}catch(Exception e){throw new RuntimeException(e);}}
  private static String constant(String name){try{Field f=MainActivity.class.getDeclaredField(name);f.setAccessible(true);return (String)f.get(null);}catch(Exception e){return null;}}
  private static Object invoke(Object target,String name){Class<?> type=target.getClass();while(type!=null){try{Method m=type.getDeclaredMethod(name);m.setAccessible(true);return m.invoke(target);}catch(NoSuchMethodException e){type=type.getSuperclass();}catch(Exception e){throw new RuntimeException(e);}}throw new AssertionError("Missing method "+name);}
  private static boolean overlay(F f){return field(f.a,"offlineView")!=null;}
  private static void tick(long n){TestScheduler.advance(n);}
  private static class F {
    final MainActivity a=new MainActivity();final WebView w=new WebView(a);final ConnectivityManager n=a.testConnectivity;
    F(int mode,boolean online){w.mode=mode;if(mode==WebView.COLD){w.url="about:blank";w.progress=0;}n.active=online;n.validated=online;a.testRoot.addView(w);a.onCreate(new Bundle());invoke(a,"onResume");tick(0);}
    void offline(){n.active=false;n.validated=false;n.lost();tick(0);}void online(){n.active=true;n.internet=true;n.validated=true;n.available();n.changed();tick(0);}
    void unvalidated(){n.active=true;n.internet=true;n.validated=false;n.changed();tick(0);}void retry(){invoke(a,"retryLoadingRoots");tick(0);}
    void forceOverlay(){invoke(a,"showOfflineView");}void pause(){invoke(a,"onPause");}void resume(){invoke(a,"onResume");tick(0);}
    void loaded(int mode){w.mode=mode;w.progress=100;w.url="https://www.christian-roots.com/";}
    void ready(){RootsStatusBarPlugin plugin=new RootsStatusBarPlugin();plugin.testActivity=a;com.getcapacitor.PluginCall call=new com.getcapacitor.PluginCall();plugin.setBackgroundColor(call);check(call.resolved,"Existing status bar call must still resolve");check(call.error==null,"Existing status bar call must not reject");tick(0);}
  }
  public static void main(String[] args){
    test("only the non-edge-to-edge Android window owns the pre-35 insets",()->{
      int original=Build.VERSION.SDK_INT;
      try {
        for(int sdk:new int[]{24,29,30,31,33,34,35,36,37}){
          Build.VERSION.SDK_INT=sdk;
          F f=new F(WebView.APP,true);
          check((sdk<35?"disable":"default").equals(f.a.testInsetsAtBridgeInit),"Wrong inset mode at bridge creation on API "+sdk);
          f.ready();
          f.a.onDestroy();
        }
      } finally { Build.VERSION.SDK_INT=original; }
    });
    test("retained Home recovers by hiding only the overlay",()->{F f=new F(WebView.APP,true);f.offline();tick(5000);check(overlay(f),"Persistent offline must show an overlay");f.online();tick(5000);check(!overlay(f),"Connection recovery must dismiss the retained-app overlay");check(f.w.loadCount==0,"Retained app must not reload");});
    test("a brief validation bounce never displays the full overlay",()->{F f=new F(WebView.APP,true);f.unvalidated();tick(250);check(!overlay(f),"No immediate full overlay for temporary validation loss");f.online();tick(5000);check(!overlay(f),"Recovered connection must remain usable");check(f.w.loadCount==0,"A bounce must not reload");});
    test("cold offline launch retains an actionable retry screen",()->{F f=new F(WebView.COLD,false);tick(5000);check(overlay(f),"Cold offline launch needs retry UI");f.online();tick(5000);check(overlay(f),"Blank document must not be exposed on reconnection");check(f.w.loadCount==0,"No automatic cold-start reload");f.retry();check(f.w.loadCount==1,"Explicit cold retry must start exactly one load");check(f.w.loadedUrls.get(0).equals("https://www.christian-roots.com"),"Retry must load the Roots production root");});
    test("successful cold retry hides only after app readiness is established",()->{F f=new F(WebView.COLD,false);tick(5000);f.online();f.retry();check(overlay(f),"Loading retry remains covered");f.loaded(WebView.APP);tick(5000);check(!overlay(f),"Ready retry document should be revealed");check(f.w.loadCount==1,"Retry should not repeat loads");});
    test("failed cold retry cannot hide the overlay just because time elapsed",()->{F f=new F(WebView.COLD,false);tick(5000);f.online();f.retry();tick(10000);check(overlay(f),"A still-cold/error document must retain retry UI");check(f.w.loadCount==1,"No automatic repeated retry loop");});
    test("a slow cold retry recovers through the actual existing status bar plugin",()->{F f=new F(WebView.COLD,false);tick(5000);f.online();f.retry();tick(10000);check(overlay(f),"Slow cold retry must remain covered after the bounded timer");f.loaded(WebView.APP);f.ready();check(!overlay(f),"Late document-ready plugin event must reveal the app");check(f.w.loadCount==1,"Late hydration must not load a second page");check(TestScheduler.pending()==0,"Late hydration must not start polling");});
    test("status bar hydration events do no connection work without an overlay or in background",()->{F f=new F(WebView.APP,true);int before=f.w.queryCount;f.ready();check(f.w.queryCount==before,"Normal status bar call must not query an uncovered app");f.forceOverlay();f.pause();f.ready();tick(5000);check(f.w.queryCount==before,"Paused status bar event must not query JS");check(overlay(f),"Paused status bar event must not change overlay");});
    test("a fresh outage invalidates an earlier retry dismissal",()->{F f=new F(WebView.COLD,false);tick(5000);f.online();f.retry();f.offline();tick(10000);check(overlay(f),"Late retry callback must not remove a current outage overlay");check(f.w.loadCount==1,"No extra reload while offline");});
    test("all hydrated reflection editors keep their document during an outage",()->{for(String route:new String[]{"/qt/write?mode=6step","/qt/write?mode=free","/qt/write?mode=sunday","/qt/photo"}){TestScheduler.reset();F f=new F(WebView.EDITOR,true);f.w.url="https://www.christian-roots.com"+route;f.offline();tick(5000);check(!overlay(f),"Editor overlay must be hidden "+route);check(f.w.noticeCount>0,"Editor must receive connectivity notice "+route);check(f.w.loadCount==0,"Editor must not reload "+route);f.forceOverlay();f.retry();check(!overlay(f),"Editor retry only dismisses overlay "+route);check(f.w.loadCount==0,"Editor retry never navigates "+route);}});
    test("retry on a retained app never jumps back to Home",()->{F f=new F(WebView.APP,true);f.w.url="https://www.christian-roots.com/community";f.forceOverlay();f.retry();check(!overlay(f),"Retained app retry should simply close the overlay");check(f.w.loadCount==0,"Must preserve current route instead of navigating Home");});
    test("unknown JavaScript state cannot authorize a reload",()->{F f=new F(WebView.UNKNOWN,true);f.forceOverlay();f.retry();tick(5000);check(f.w.loadCount==0,"Unknown JS must never authorize navigation");check(overlay(f),"Unknown state must not expose an unverified document");});
    test("Android INTERNET without VALIDATED remains offline",()->{F f=new F(WebView.APP,true);f.unvalidated();tick(5000);check(overlay(f),"Unvalidated internet must not count as a recovered network");check(f.w.loadCount==0,"No false-online reload");});
    test("background network callbacks do not run UI or JavaScript work",()->{F f=new F(WebView.APP,true);f.pause();int before=f.w.queryCount;f.unvalidated();tick(5000);check(f.w.queryCount==before,"No background JavaScript checks");check(!overlay(f),"No new background overlay");});
    test("resume rechecks a connection changed while backgrounded",()->{F f=new F(WebView.APP,true);f.pause();f.unvalidated();tick(5000);f.resume();tick(5000);check(overlay(f),"Foreground resume must observe persistent disconnection");f.pause();f.n.active=true;f.n.validated=true;f.resume();tick(5000);check(!overlay(f),"Resume on restored network must recover existing app");check(f.w.loadCount==0,"Resume should preserve the existing document");});
    test("network event bursts coalesce and no polling remains",()->{F f=new F(WebView.APP,true);int before=f.w.queryCount;for(int i=0;i<100;i++){f.n.changed();f.n.available();}tick(5000);check(f.w.queryCount-before<=2,"A callback burst must not create one JS check per callback");check(TestScheduler.pending()==0,"No recurring checks/timers may remain after settling");int settled=f.w.queryCount;tick(60000);check(f.w.queryCount==settled,"No background polling");});
    test("repeated offline events cannot postpone confirmation forever",()->{F f=new F(WebView.APP,true);f.unvalidated();for(int i=0;i<20;i++){tick(100);f.n.changed();f.n.lost();}check(overlay(f),"Persistent offline callback noise must not reset the one-shot deadline");check(TestScheduler.pending()==0,"Repeated same-state events must settle");});
    test("confirmation rechecks restored capabilities even without another callback",()->{F f=new F(WebView.APP,true);f.unvalidated();tick(300);f.n.validated=true;tick(5000);check(!overlay(f),"Latest capabilities must win when a recovered callback is absent");check(f.w.loadCount==0,"Capability recheck must not navigate");});
    test("pausing cancels a pending disconnection confirmation",()->{F f=new F(WebView.APP,true);f.unvalidated();f.pause();tick(5000);check(!overlay(f),"Pending offline UI must be cancelled on pause");});
    test("destroy cancels timers and unregisters the network callback",()->{F f=new F(WebView.APP,true);f.unvalidated();int before=f.w.queryCount;f.a.onDestroy();tick(10000);check(f.w.queryCount==before,"Destroyed activity cannot query JS");check(f.n.unregisterCalls==1,"Network callback must unregister exactly once");check(TestScheduler.pending()==0,"Destroyed activity leaves no scheduled jobs");});
    test("a late JavaScript answer cannot alter a different route",()->{F f=new F(WebView.APP,true);f.forceOverlay();f.w.defer=true;f.retry();check(!f.w.pending.isEmpty(),"Document check must be pending");f.w.url="https://www.christian-roots.com/qt/write";f.w.mode=WebView.EDITOR;f.w.replyAll();tick(5000);check(f.w.loadCount==0,"Stale route result cannot navigate");check(overlay(f),"Stale route result cannot dismiss another route's overlay");});
    test("a late JavaScript answer cannot run after pause",()->{F f=new F(WebView.APP,true);f.forceOverlay();f.w.defer=true;f.retry();check(!f.w.pending.isEmpty(),"Expected an async JS answer");f.pause();f.w.replyAll();tick(5000);check(overlay(f),"Old foreground answer cannot change background UI");check(f.w.loadCount==0,"Old foreground answer cannot navigate after pause");});
    test("a late JavaScript answer cannot run after destroy",()->{F f=new F(WebView.APP,true);f.forceOverlay();f.w.defer=true;f.retry();f.a.onDestroy();f.w.replyAll();tick(5000);check(overlay(f),"Destroyed activity cannot accept late JS result");check(f.w.loadCount==0,"Destroyed activity cannot navigate");});
    test("foreign origins cannot claim retained Roots app readiness",()->{for(String url:new String[]{"https://unrelated.example/","https://www.christian-roots.com.evil.example/","https://attacker@www.christian-roots.com/","http://www.christian-roots.com/","https://www.christian-roots.com:444/"}){TestScheduler.reset();F f=new F(WebView.APP,true);f.w.url=url;f.forceOverlay();f.retry();tick(5000);check(overlay(f),"Foreign document must not dismiss Roots offline UI: "+url);check(f.w.loadCount==0,"Foreign state cannot authorize a reload: "+url);}});
    test("connection recovery during a pending offline answer avoids a stale overlay",()->{F f=new F(WebView.APP,true);f.w.defer=true;f.unvalidated();tick(5000);check(!f.w.pending.isEmpty(),"Offline JS check should be pending");f.n.active=true;f.n.validated=true;f.n.changed();f.w.replyAll();tick(5000);f.w.replyAll();check(!overlay(f),"Older offline result must not override restored connectivity");check(f.w.loadCount==0,"Recovery must not navigate");});
    test("same-URL hydration between async checks cannot discard an editor",()->{F f=new F(WebView.COLD,true);f.w.url="https://www.christian-roots.com/qt/write";f.forceOverlay();f.w.defer=true;f.retry();check(!f.w.pending.isEmpty(),"Cold state answer must be queued");f.w.mode=WebView.EDITOR;f.w.replyAll();tick(5000);f.w.replyAll();check(f.w.loadCount==0,"Atomic DOM recheck must preserve an editor hydrated at the same URL");check(f.w.mode==WebView.EDITOR,"Editor state must be preserved");check(!overlay(f),"Verified retained editor may dismiss the overlay");});
    test("same-URL hydration between async checks preserves a retained app",()->{F f=new F(WebView.COLD,true);f.w.url="https://www.christian-roots.com/community";f.forceOverlay();f.w.defer=true;f.retry();f.w.mode=WebView.APP;f.w.replyAll();tick(5000);f.w.replyAll();check(f.w.loadCount==0,"Atomic DOM recheck must preserve retained app hydration");check(!overlay(f),"Verified retained app may dismiss the overlay");});
    test("a late answer from a replaced WebView cannot affect the new view",()->{F f=new F(WebView.APP,true);f.forceOverlay();f.w.defer=true;f.retry();f.a.testRoot.removeView(f.w);WebView replacement=new WebView(f.a);replacement.mode=WebView.EDITOR;f.a.testRoot.addView(replacement);f.w.replyAll();tick(5000);check(overlay(f),"An old WebView answer cannot dismiss the new view's overlay");check(replacement.loadCount==0&&f.w.loadCount==0,"Neither view may navigate from an old answer");});
    test("multiple cold retry taps coalesce while a load is in progress",()->{F f=new F(WebView.COLD,false);tick(5000);f.online();f.retry();f.retry();f.retry();check(f.w.loadCount==1,"Repeated taps must start one load");tick(5000);check(overlay(f),"Failed load must remain covered");f.retry();check(f.w.loadCount==2,"After the bounded check the user may explicitly try again");});
    test("trusted production host aliases and port retain the app",()->{for(String url:new String[]{"https://christian-roots.com/qt","https://www.christian-roots.com:443/community"}){TestScheduler.reset();F f=new F(WebView.APP,true);f.w.url=url;f.forceOverlay();f.retry();check(!overlay(f),"Trusted Roots origin must be recognized: "+url);check(f.w.loadCount==0,"Trusted retained Roots app must not reload");}});
    capturedScript=constant("DOCUMENT_STATE_SCRIPT");
    if(capturedScript!=null)System.out.println("SCRIPT\\t"+Base64.getEncoder().encodeToString(capturedScript.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    String retryScript=constant("RETRY_NAVIGATION_SCRIPT");if(retryScript!=null)System.out.println("RETRY_SCRIPT\\t"+Base64.getEncoder().encodeToString(retryScript.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    if(failed>0)throw new AssertionError(failed+" failed / "+(passed+failed)+" native recovery groups: "+failures);
    System.out.println("PASS Android connection recovery: "+passed+" groups; actual MainActivity and status bar plugin compiled/executed; lifecycle, network, retry, stale callbacks and reflection protection.");
  }
}
`;
if (require.main === module) {
  try { run(); } catch (error) { console.error(error.stack || error); process.exitCode = 1; }
}
