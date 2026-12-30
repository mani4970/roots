import UIKit
import WebKit
import Capacitor

@objc(RootsKakaoInvitePlugin)
public class RootsKakaoInvitePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RootsKakaoInvitePlugin"
    public let jsName = "RootsKakaoInvite"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise)
    ]

    static var scheme: String? {
        let types = Bundle.main.object(forInfoDictionaryKey: "CFBundleURLTypes") as? [[String: Any]]
        let item = types?.first { $0["CFBundleURLName"] as? String == "com.rootspuce.app.kakaolink" }
        guard let schemes = item?["CFBundleURLSchemes"] as? [String],
              let value = schemes.first,
              value.range(of: "^kakao[a-f0-9]{32}$", options: .regularExpression) != nil else { return nil }
        return value
    }

    @objc func status(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let scheme = Self.scheme, let url = URL(string: "kakaolink://send") else {
                call.reject("Kakao invitation is not configured")
                return
            }
            call.resolve(["scheme": scheme, "installed": UIApplication.shared.canOpenURL(url)])
        }
    }

    // Only the SDK's outgoing share URL. Keep Capacitor's navigation delegate,
    // Universal Links and sign-in callbacks intact.
    public override func shouldOverrideLoad(_ navigationAction: WKNavigationAction) -> NSNumber? {
        guard let url = navigationAction.request.url, url.scheme?.lowercased() == "kakaolink" else { return nil }
        if url.host?.lowercased() == "send", url.user == nil, url.password == nil, url.port == nil {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
        }
        return NSNumber(value: true)
    }
}
