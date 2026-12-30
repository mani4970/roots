package com.rootspuce.app;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.CapConfig;

import org.json.JSONException;

import android.os.LocaleList;

import java.util.Locale;
import java.util.Objects;
import java.net.URI;
import java.net.URISyntaxException;

public class MainActivity extends BridgeActivity {
    private static final String ROOTS_URL = "https://www.christian-roots.com";
    private static final long CONNECTION_CONFIRM_DELAY_MS = 1200;
    private static final long RETRY_DOCUMENT_CHECK_DELAY_MS = 2500;
    private static final String DOCUMENT_STATE_SCRIPT = "(function(){"
            + "var root=document.documentElement;if(!root)return 'cold';"
            + "if(root.getAttribute('data-roots-editor-ready')==='true')return 'editor';"
            + "if(root.getAttribute('data-native-app')==='true'"
            + "&&root.getAttribute('data-native-platform')==='android'"
            + "&&!document.getElementById('roots-error-title')"
            + "&&!document.getElementById('roots-global-error-title'))return 'app';"
            + "return 'cold';})()";
    private static final String RETRY_NAVIGATION_SCRIPT = "(function(){var loc;"
            + "try{loc=new URL(window.location.href);}catch(e){return null;}"
            + "if(loc.protocol!=='https:'||loc.username||loc.password"
            + "||(loc.port&&loc.port!=='443')"
            + "||(loc.hostname!=='christian-roots.com'&&loc.hostname!=='www.christian-roots.com'))return null;"
            + "var state="
            + DOCUMENT_STATE_SCRIPT
            + ";if(state==='editor'||state==='app')return state;"
            + "window.location.href='" + ROOTS_URL + "';return 'loading';})()";

    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback networkCallback;
    private final Handler connectionHandler = new Handler(Looper.getMainLooper());
    private Runnable pendingConnectionCheck;
    private Runnable pendingRetryCheck;
    private View offlineView;
    private boolean isConnected = true;
    private boolean connectionObserved;
    private boolean activityActive;
    private boolean retryLoading;
    private long connectionGeneration;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // On Android 14 and earlier this activity fits inside the system bars.
        // Keep OS fitting and avoid a second inset from Capacitor's decor listener.
        // BridgeActivity reads config in super.onCreate. Leave edge-to-edge on 15+ alone.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            config = CapConfig.loadDefault(this);
            try {
                config.getPluginConfiguration("SystemBars").getConfigJSON()
                        .put("insetsHandling", "disable");
            } catch (JSONException e) {
                Log.w("Roots", "Keeping the bundled SystemBars configuration", e);
            }
        }

        registerPlugin(RootsStatusBarPlugin.class);
        registerPlugin(RootsWordCardExportPlugin.class);
        if (getString(R.string.roots_kakao_scheme).matches("kakao[a-f0-9]{32}")) {
            registerPlugin(RootsKakaoInvitePlugin.class);
        }
        super.onCreate(savedInstanceState);
        connectivityManager = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        isConnected = hasInternetConnection();
        registerNetworkCallback();
    }

    @Override
    public void onResume() {
        super.onResume();
        activityActive = true;
        requestConnectionCheck(true);
    }

    @Override
    public void onPause() {
        activityActive = false;
        cancelConnectionChecks();
        super.onPause();
    }

    @Override
    public void onDestroy() {
        activityActive = false;
        cancelConnectionChecks();
        if (connectivityManager != null && networkCallback != null) {
            try {
                connectivityManager.unregisterNetworkCallback(networkCallback);
            } catch (Exception ignored) {
                // Callback may already be unregistered when Android tears down the activity.
            }
        }
        super.onDestroy();
    }

    private void registerNetworkCallback() {
        if (connectivityManager == null) {
            return;
        }

        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(@NonNull Network network) {
                runOnUiThread(() -> requestConnectionCheck(false));
            }

            @Override
            public void onLost(@NonNull Network network) {
                runOnUiThread(() -> requestConnectionCheck(false));
            }

            @Override
            public void onCapabilitiesChanged(@NonNull Network network, @NonNull NetworkCapabilities capabilities) {
                runOnUiThread(() -> requestConnectionCheck(false));
            }
        };

        connectivityManager.registerDefaultNetworkCallback(networkCallback);
    }

    private boolean isCurrentConnectionCheck(long generation) {
        return activityActive && !isFinishing() && !isDestroyed()
                && generation == connectionGeneration;
    }

    private void cancelConnectionChecks() {
        connectionGeneration++;
        if (pendingConnectionCheck != null) {
            connectionHandler.removeCallbacks(pendingConnectionCheck);
            pendingConnectionCheck = null;
        }
        if (pendingRetryCheck != null) {
            connectionHandler.removeCallbacks(pendingRetryCheck);
            pendingRetryCheck = null;
        }
        retryLoading = false;
    }

    private void requestConnectionCheck(boolean force) {
        if (!activityActive || isFinishing() || isDestroyed()) return;
        boolean online = hasInternetConnection();
        // Repeated capability callbacks neither issue more JS checks nor keep
        // postponing the single offline confirmation timer.
        if (!force && connectionObserved && online == isConnected) return;
        cancelConnectionChecks();
        connectionObserved = true;
        isConnected = online;
        final long generation = connectionGeneration;
        pendingConnectionCheck = () -> {
            pendingConnectionCheck = null;
            if (isCurrentConnectionCheck(generation)) updateOfflineView(generation);
        };
        connectionHandler.postDelayed(pendingConnectionCheck,
                online ? 0 : CONNECTION_CONFIRM_DELAY_MS);
    }

    // The existing status-bar call follows NativeStatusBar's React mount.
    // A slow cold retry can therefore recover after the one-shot check without
    // polling, even when the network itself has not changed again.
    void onRootsDocumentReady() {
        if (activityActive && offlineView != null) requestConnectionCheck(true);
    }

    private void updateOfflineView(long generation) {
        if (!isCurrentConnectionCheck(generation)) return;
        if (hasInternetConnection() != isConnected) {
            requestConnectionCheck(true);
            return;
        }
        readDocumentState(generation, state -> {
            if (!isCurrentConnectionCheck(generation) || state == null) return;
            boolean online = hasInternetConnection();
            if (online != isConnected) {
                requestConnectionCheck(true);
                return;
            }
            if ("editor".equals(state)) {
                // A hydrated editor owns its network notice. Keep its current document and input.
                hideOfflineView();
                notifyReflectionConnectivity();
            } else if ("app".equals(state) && online) {
                // A retained app document needs no navigation or reload.
                hideOfflineView();
            } else if (!online) {
                showOfflineView();
            }
            // A blank/error cold start still requires an explicit retry.
        });
    }

    private boolean isEmptyOrErrorDocument(String url) {
        return url == null || url.isEmpty() || "about:blank".equals(url)
                || url.startsWith("chrome-error://");
    }

    private boolean isRootsDocument(String url) {
        try {
            URI uri = new URI(url);
            String host = uri.getHost();
            return "https".equalsIgnoreCase(uri.getScheme())
                    && uri.getUserInfo() == null
                    && (uri.getPort() == -1 || uri.getPort() == 443)
                    && ("christian-roots.com".equalsIgnoreCase(host)
                        || "www.christian-roots.com".equalsIgnoreCase(host));
        } catch (URISyntaxException | IllegalArgumentException exception) {
            return false;
        }
    }

    private void readDocumentState(long generation, ValueCallback<String> callback) {
        if (!isCurrentConnectionCheck(generation)) {
            callback.onReceiveValue(null);
            return;
        }
        WebView webView = findWebView(findViewById(android.R.id.content));
        if (webView == null) {
            callback.onReceiveValue("cold");
            return;
        }
        String documentUrl = webView.getUrl();
        if (isEmptyOrErrorDocument(documentUrl)) {
            callback.onReceiveValue("cold");
            return;
        }
        if (!isRootsDocument(documentUrl)) {
            callback.onReceiveValue(null);
            return;
        }
        try {
            webView.evaluateJavascript(DOCUMENT_STATE_SCRIPT,
                result -> {
                    if (!isCurrentConnectionCheck(generation)
                            || webView != findWebView(findViewById(android.R.id.content))
                            || !Objects.equals(documentUrl, webView.getUrl())) {
                        callback.onReceiveValue(null);
                        return;
                    }
                    if ("\"editor\"".equals(result)) {
                        callback.onReceiveValue("editor");
                    } else if ("\"app\"".equals(result)) {
                        callback.onReceiveValue("app");
                    } else if ("\"cold\"".equals(result)) {
                        callback.onReceiveValue("cold");
                    } else {
                        // No answer is not permission to discard a document.
                        callback.onReceiveValue(null);
                    }
                }
            );
        } catch (RuntimeException exception) {
            callback.onReceiveValue(null);
        }
    }

    private void notifyReflectionConnectivity() {
        WebView webView = findWebView(findViewById(android.R.id.content));
        if (webView == null) {
            return;
        }
        boolean online = hasInternetConnection();
        webView.evaluateJavascript(
                "if (document.documentElement.getAttribute('data-roots-editor-ready') === 'true') {"
                        + "window.dispatchEvent(new CustomEvent('roots-qt-connectivity', {detail: {online: "
                        + online + "}}));}",
                null
        );
    }

    private boolean hasInternetConnection() {
        if (connectivityManager == null) {
            return true;
        }
        Network activeNetwork = connectivityManager.getActiveNetwork();
        if (activeNetwork == null) {
            return false;
        }
        NetworkCapabilities capabilities = connectivityManager.getNetworkCapabilities(activeNetwork);
        return capabilities != null
                && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }

    private OfflineCopy getOfflineCopy() {
        Locale locale;
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.N) {
            LocaleList locales = getResources().getConfiguration().getLocales();
            locale = locales != null && !locales.isEmpty() ? locales.get(0) : Locale.getDefault();
        } else {
            locale = getResources().getConfiguration().locale;
        }
        String language = locale != null ? locale.getLanguage() : "en";
        switch (language) {
            case "ko":
                return new OfflineCopy(
                        "인터넷 연결이 필요해요",
                        "Roots를 불러오려면 인터넷 연결이 필요합니다.\n연결 상태를 확인한 뒤 다시 시도해 주세요.",
                        "다시 시도"
                );
            case "de":
                return new OfflineCopy(
                        "Internetverbindung erforderlich",
                        "Roots benötigt eine Internetverbindung.\nBitte überprüfe deine Verbindung und versuche es erneut.",
                        "Erneut versuchen"
                );
            case "fr":
                return new OfflineCopy(
                        "Connexion Internet requise",
                        "Roots a besoin d’une connexion Internet.\nVérifie ta connexion, puis réessaie.",
                        "Réessayer"
                );
            case "es":
                return new OfflineCopy(
                        "Se necesita conexión a Internet",
                        "Roots necesita conexión a Internet para cargarse.\nComprueba tu conexión e inténtalo de nuevo.",
                        "Intentar de nuevo"
                );
            default:
                return new OfflineCopy(
                        "Internet connection needed",
                        "Roots needs an internet connection to load.\nPlease check your connection and try again.",
                        "Try again"
                );
        }
    }

    private void showOfflineView() {
        if (offlineView != null) {
            return;
        }

        ViewGroup root = findViewById(android.R.id.content);
        if (root == null) {
            return;
        }

        OfflineCopy copy = getOfflineCopy();
        FrameLayout overlay = new FrameLayout(this);
        overlay.setBackgroundColor(Color.rgb(250, 242, 229));
        overlay.setClickable(true);
        overlay.setFocusable(true);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setPadding(dp(24), dp(34), dp(24), dp(34));
        card.setBackground(ContextCompat.getDrawable(this, R.drawable.offline_card_background));

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.roots_offline_logo);
        logo.setContentDescription("Roots");
        logo.setAdjustViewBounds(true);
        LinearLayout.LayoutParams logoParams = new LinearLayout.LayoutParams(dp(92), dp(92));
        logoParams.bottomMargin = dp(22);
        card.addView(logo, logoParams);

        TextView title = new TextView(this);
        title.setText(copy.title);
        title.setTextColor(Color.rgb(45, 71, 45));
        title.setTextSize(24);
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        title.setIncludeFontPadding(true);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        card.addView(title, titleParams);

        TextView message = new TextView(this);
        message.setText(copy.message);
        message.setTextColor(Color.rgb(89, 102, 89));
        message.setTextSize(16);
        message.setGravity(Gravity.CENTER);
        message.setLineSpacing(dp(2), 1.0f);
        LinearLayout.LayoutParams messageParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        messageParams.topMargin = dp(12);
        card.addView(message, messageParams);

        Button retry = new Button(this);
        retry.setText(copy.button);
        retry.setAllCaps(false);
        retry.setTextColor(Color.WHITE);
        retry.setTextSize(16);
        retry.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        retry.setBackground(ContextCompat.getDrawable(this, R.drawable.offline_retry_button_background));
        retry.setPadding(dp(24), dp(10), dp(24), dp(10));
        retry.setOnClickListener(v -> retryLoadingRoots());
        LinearLayout.LayoutParams buttonParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                dp(52)
        );
        buttonParams.topMargin = dp(26);
        card.addView(retry, buttonParams);

        FrameLayout.LayoutParams cardParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        cardParams.gravity = Gravity.CENTER;
        cardParams.leftMargin = dp(24);
        cardParams.rightMargin = dp(24);
        overlay.addView(card, cardParams);

        root.addView(overlay, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        offlineView = overlay;
    }

    private void retryLoadingRoots() {
        if (!activityActive || retryLoading || isFinishing() || isDestroyed()) return;
        cancelConnectionChecks();
        final long generation = connectionGeneration;
        readDocumentState(generation, state -> {
            if (!isCurrentConnectionCheck(generation) || state == null) return;
            isConnected = hasInternetConnection();
            connectionObserved = true;
            if ("editor".equals(state)) {
                hideOfflineView();
                notifyReflectionConnectivity();
                return;
            }
            if ("app".equals(state) && isConnected) {
                hideOfflineView();
            } else if ("cold".equals(state) && isConnected) {
                retryLoading = true;
                reloadRootWebView(generation);
                pendingRetryCheck = () -> {
                    pendingRetryCheck = null;
                    retryLoading = false;
                    if (isCurrentConnectionCheck(generation)) updateOfflineView(generation);
                };
                connectionHandler.postDelayed(pendingRetryCheck, RETRY_DOCUMENT_CHECK_DELAY_MS);
            } else {
                pulseOfflineView();
            }
        });
    }

    private void pulseOfflineView() {
        if (offlineView == null) return;
        View currentOfflineView = offlineView;
        currentOfflineView.animate()
                .scaleX(0.985f)
                .scaleY(0.985f)
                .setDuration(80)
                .withEndAction(() -> currentOfflineView.animate().scaleX(1f).scaleY(1f).setDuration(120).start())
                .start();
    }

    private void hideOfflineView() {
        if (offlineView == null) {
            return;
        }
        ViewGroup parent = (ViewGroup) offlineView.getParent();
        if (parent != null) {
            parent.removeView(offlineView);
        }
        offlineView = null;
    }

    private void reloadRootWebView(long generation) {
        if (!isCurrentConnectionCheck(generation)) return;
        WebView webView = findWebView(findViewById(android.R.id.content));
        if (webView == null) return;
        String url = webView.getUrl();
        if (isEmptyOrErrorDocument(url)) {
            webView.loadUrl(ROOTS_URL);
            return;
        }
        if (!isRootsDocument(url)) return;
        // Check the *current* DOM atomically with navigation. A same-URL page
        // may have mounted an editor after the earlier async state check.
        try {
            webView.evaluateJavascript(RETRY_NAVIGATION_SCRIPT, result -> {
                if (isCurrentConnectionCheck(generation)
                        && webView == findWebView(findViewById(android.R.id.content))
                        && ("\"editor\"".equals(result) || "\"app\"".equals(result))) {
                    requestConnectionCheck(true);
                }
            });
        } catch (RuntimeException ignored) {
            // Keep the retry screen; an unavailable JS context never permits a reload.
        }
    }

    private WebView findWebView(View view) {
        if (view instanceof WebView) {
            return (WebView) view;
        }
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                WebView webView = findWebView(group.getChildAt(i));
                if (webView != null) {
                    return webView;
                }
            }
        }
        return null;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private static class OfflineCopy {
        final String title;
        final String message;
        final String button;

        OfflineCopy(String title, String message, String button) {
            this.title = title;
            this.message = message;
            this.button = button;
        }
    }
}
