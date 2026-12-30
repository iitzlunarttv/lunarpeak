import SwiftUI
import WebKit
import UIKit

@main
struct LunarPeakApp: App {
    var body: some Scene {
        WindowGroup {
            LunarWebContainer()
                .background(Color(red: 0.043, green: 0.051, blue: 0.071))
                .ignoresSafeArea()
                .preferredColorScheme(.dark)
        }
    }
}

final class LunarWebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private var webView: WKWebView!
    private var localServer: LocalWebServer?
    private let bleBridge = CoreBluetoothBridge()

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.043, green: 0.051, blue: 0.071, alpha: 1.0)
        UIApplication.shared.isIdleTimerDisabled = true

        let contentController = WKUserContentController()
        let userScript = WKUserScript(
            source: CoreBluetoothBridge.bootstrapJS,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: false
        )
        contentController.addUserScript(userScript)
        contentController.add(bleBridge, name: "lunarBle")

        let config = WKWebViewConfiguration()
        config.userContentController = contentController
        config.websiteDataStore = .default()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []

        webView = WKWebView(frame: view.bounds, configuration: config)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.isOpaque = false
        webView.backgroundColor = view.backgroundColor
        webView.scrollView.backgroundColor = view.backgroundColor
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        webView.navigationDelegate = self
        webView.uiDelegate = self
        bleBridge.webView = webView

        view.addSubview(webView)
        bootLocalWebBundle()
    }

    private func bootLocalWebBundle() {
        guard let webDir = Bundle.main.resourceURL?.appendingPathComponent("Web") else {
            return
        }
        let server = LocalWebServer(webRoot: webDir)
        localServer = server
        server.start(preferredPort: 19421) { [weak self] port in
            DispatchQueue.main.async {
                if let url = URL(string: "http://127.0.0.1:\(port)/") {
                    self?.webView.load(URLRequest(url: url))
                }
            }
        }
    }

    // Support JS confirm() & alert() natively inside iOS app
    func webView(_ webView: WKWebView,
                 runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: "LunarPeak", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView,
                 runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: "LunarPeak", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(alert, animated: true)
    }

    deinit {
        localServer?.stop()
    }
}

struct LunarWebContainer: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> LunarWebViewController {
        LunarWebViewController()
    }
    func updateUIViewController(_ uiViewController: LunarWebViewController, context: Context) {}
}
