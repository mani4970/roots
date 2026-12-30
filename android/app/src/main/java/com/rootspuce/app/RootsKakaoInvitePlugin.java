package com.rootspuce.app;

import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.URISyntaxException;

@CapacitorPlugin(name = "RootsKakaoInvite")
public class RootsKakaoInvitePlugin extends Plugin {
    private static final String TALK = "com.kakao.talk";

    private Intent shareIntent(Uri data) {
        return new Intent(Intent.ACTION_VIEW, data).setPackage(TALK).addCategory(Intent.CATEGORY_BROWSABLE);
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject result = new JSObject();
        result.put("scheme", getContext().getString(R.string.roots_kakao_scheme));
        result.put("installed", shareIntent(Uri.parse("kakaolink://send"))
                .resolveActivity(getContext().getPackageManager()) != null);
        call.resolve(result);
    }

    @Override
    public Boolean shouldOverrideLoad(Uri url) {
        Uri data = url;
        if ("intent".equalsIgnoreCase(url.getScheme())) {
            try {
                Intent parsed = Intent.parseUri(url.toString(), Intent.URI_INTENT_SCHEME);
                data = parsed.getData();
                if (data == null || !"kakaolink".equalsIgnoreCase(data.getScheme())) return null;
                if (parsed.getPackage() != null && !TALK.equals(parsed.getPackage())) return true;
            } catch (URISyntaxException | RuntimeException invalid) {
                return url.toString().contains("scheme=kakaolink") ? Boolean.TRUE : null;
            }
        }
        if (!"kakaolink".equalsIgnoreCase(data.getScheme())) return null;
        if (!"send".equalsIgnoreCase(data.getEncodedAuthority())) return true;

        // Only pass the data URI to the known application. Never launch an
        // arbitrary parsed component, extras, flags, selector or fallback URL.
        try {
            getActivity().startActivity(shareIntent(data));
        } catch (android.content.ActivityNotFoundException | SecurityException unavailable) {
            // KakaoTalk may have been removed since the status check.
        }
        return true;
    }
}
