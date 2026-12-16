import UIKit
import WebKit

/** The window: one web view showing the bundled interface. */
final class ViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private let registry = Registry()
    private let screens = Screens()
    private var web: WKWebView!
    private var bridge: Bridge!
    private var dark = false

    /** The design's light background, shown before the page draws. */
    private static let background = UIColor(red: 0xE6 / 255, green: 0xEB / 255, blue: 0xDF / 255, alpha: 1)

    override func loadView() {
        let configuration = WKWebViewConfiguration()
        configuration.setURLSchemeHandler(SchemeHandler(registry: registry), forURLScheme: SCHEME)
        configuration.allowsInlineMediaPlayback = true
        // Nothing plays by itself.
        configuration.mediaTypesRequiringUserActionForPlayback = .all
        configuration.dataDetectorTypes = []

        let page = WKUserContentController()
        page.addUserScript(WKUserScript(source: Bridge.script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        configuration.userContentController = page

        web = WKWebView(frame: .zero, configuration: configuration)
        web.isOpaque = false
        web.backgroundColor = Self.background
        web.scrollView.backgroundColor = Self.background
        // The page keeps clear of the notch and the home indicator itself.
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.allowsLinkPreview = false
        web.navigationDelegate = self
        web.uiDelegate = self
        #if DEBUG
        if #available(iOS 16.4, *) { web.isInspectable = true }
        #endif

        screens.host = self
        bridge = Bridge(web: web, host: self, registry: registry, screens: screens)
        page.add(bridge, name: Bridge.name)
        page.add(bridge, name: Bridge.logName)
        view = web
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        web.load(URLRequest(url: URL(string: "\(ORIGIN)/index.html")!))
    }

    override func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        let insets = view.safeAreaInsets
        bridge.setInsets(["top": insets.top, "bottom": insets.bottom, "left": insets.left, "right": insets.right])
    }

    func setDark(_ on: Bool) {
        dark = on
        view.window?.overrideUserInterfaceStyle = on ? .dark : .light
        setNeedsStatusBarAppearanceUpdate()
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { dark ? .lightContent : .darkContent }

    /** The page never navigates anywhere else. */
    func webView(
        _ webView: WKWebView,
        decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        decisionHandler(action.request.url?.scheme == SCHEME ? .allow : .cancel)
    }

    /** A page that was dropped while in the background is drawn again. */
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }
}
