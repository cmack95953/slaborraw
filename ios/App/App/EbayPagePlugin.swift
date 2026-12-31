import UIKit
import WebKit
import Capacitor

/// Loads an eBay sold-search page in a hidden WKWebView (real Safari engine, shared cookies)
/// and returns the rendered HTML so the app can read sold listings when plain HTTP is challenged.
@objc(EbayPagePlugin)
public class EbayPagePlugin: CAPPlugin, CAPBridgedPlugin, WKNavigationDelegate {
    public let identifier = "EbayPagePlugin"
    public let jsName = "EbayPage"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "load", returnType: CAPPluginReturnPromise)
    ]

    private var hiddenWebView: WKWebView?
    private var pending: CAPPluginCall?
    private var status: Int = 0
    private var generation = 0
    private var retried = false

    @objc func load(_ call: CAPPluginCall) {
        guard let urlString = call.getString("url"), let url = URL(string: urlString), url.scheme == "https" else {
            call.reject("Missing url")
            return
        }
        let timeoutMs = call.getInt("timeoutMs") ?? 15000
        DispatchQueue.main.async {
            if let previous = self.pending {
                previous.reject("Replaced by a newer request")
                self.pending = nil
            }
            self.pending = call
            self.status = 0
            self.generation += 1
            self.retried = false
            let current = self.generation
            let view = self.ensureWebView()
            var request = URLRequest(url: url)
            request.setValue("en-US,en;q=0.9", forHTTPHeaderField: "Accept-Language")
            view.load(request)
            DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(timeoutMs)) {
                guard current == self.generation, let waiting = self.pending else { return }
                self.readHtml(waiting, current: current, timedOut: true)
            }
        }
    }

    private func ensureWebView() -> WKWebView {
        if let existing = hiddenWebView { return existing }
        let config = WKWebViewConfiguration()
        config.websiteDataStore = WKWebsiteDataStore.default()
        let view = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 844), configuration: config)
        view.navigationDelegate = self
        view.isUserInteractionEnabled = false
        view.alpha = 0.01
        if let host = self.bridge?.viewController?.view {
            host.insertSubview(view, at: 0)
        }
        hiddenWebView = view
        return view
    }

    public func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if navigationResponse.isForMainFrame, let http = navigationResponse.response as? HTTPURLResponse {
            status = http.statusCode
        }
        decisionHandler(.allow)
    }

    public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let call = pending else { return }
        let current = generation
        // Give client-side rendering and any automatic challenge redirect a moment to settle.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) {
            guard current == self.generation, self.pending === call else { return }
            self.readHtml(call, current: current, timedOut: false)
        }
    }

    public func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        failPending(error)
    }

    public func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        failPending(error)
    }

    private func failPending(_ error: Error) {
        guard let call = pending else { return }
        pending = nil
        generation += 1
        call.reject(error.localizedDescription)
    }

    private func readHtml(_ call: CAPPluginCall, current: Int, timedOut: Bool) {
        guard let view = hiddenWebView else {
            pending = nil
            call.reject("Web view unavailable")
            return
        }
        view.evaluateJavaScript("document.documentElement ? document.documentElement.outerHTML : ''") { result, error in
            guard current == self.generation, self.pending === call else { return }
            let html = (result as? String) ?? ""
            let challenged = html.range(of: "pardon our interruption|captcha|splashui/challenge|bot challenge", options: [.regularExpression, .caseInsensitive]) != nil
            let hasListings = html.range(of: "/itm/") != nil
            if !timedOut && challenged && !hasListings && !self.retried {
                // Challenge pages sometimes resolve themselves; wait once more before giving up.
                self.retried = true
                DispatchQueue.main.asyncAfter(deadline: .now() + 4.0) {
                    guard current == self.generation, self.pending === call else { return }
                    self.readHtml(call, current: current, timedOut: true)
                }
                return
            }
            self.pending = nil
            self.generation += 1
            if html.isEmpty, let error = error {
                call.reject(error.localizedDescription)
                return
            }
            call.resolve([
                "html": html,
                "status": self.status,
                "url": view.url?.absoluteString ?? "",
                "timedOut": timedOut
            ])
        }
    }
}

class SlabBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(EbayPagePlugin())
    }
}
