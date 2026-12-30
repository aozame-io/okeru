import AuthenticationServices
import UIKit
import WebKit

/// One web view with the page, and what the page asks the device for.
final class PageController: UIViewController {
  private struct About: Decodable {
    let allow: [String]
    let types: [String: String]
  }
  private static let start = URL(string: "app://localhost/")!
  private let about: About = {
    let file = Bundle.main.url(forResource: "okeru", withExtension: "json")!
    return try! JSONDecoder().decode(About.self, from: Data(contentsOf: file))
  }()
  private var web: WKWebView!
  /// Lies over the web view until the page is drawn, since that one is white until then.
  private let cover = UIView()
  private var saving: Saving?
  private var signing: ASWebAuthenticationSession?

  override func loadView() {
    let configuration = WKWebViewConfiguration()
    configuration.setURLSchemeHandler(PageFiles(types: about.types), forURLScheme: "app")
    configuration.allowsInlineMediaPlayback = true
    configuration.preferences.isElementFullscreenEnabled = true
    let content = configuration.userContentController
    let script = Bundle.main.url(forResource: "page", withExtension: "js")!
    content.addUserScript(
      WKUserScript(
        source: try! String(contentsOf: script, encoding: .utf8), injectionTime: .atDocumentStart,
        forMainFrameOnly: true))
    content.addScriptMessageHandler(self, contentWorld: .page, name: "okeru")

    web = WKWebView(frame: .zero, configuration: configuration)
    web.navigationDelegate = self
    web.uiDelegate = self
    web.allowsBackForwardNavigationGestures = true
    #if DEBUG
      if #available(iOS 16.4, *) { web.isInspectable = true }
    #endif
    // The web view colours what lies beside the page (under the clock, for one) like the page itself, as Safari does.
    // It does so only while nobody else gives it a colour or makes it transparent
    let root = UIView()
    root.backgroundColor = UIColor(named: "Background")
    cover.backgroundColor = root.backgroundColor
    for one in [web!, cover] {
      one.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      root.addSubview(one)
    }
    view = root
    web.load(URLRequest(url: Self.start))
  }

  private func isOwn(_ address: URL?) -> Bool {
    address?.scheme == "app" && address?.host == "localhost"
  }
  private func isOwn(_ origin: WKSecurityOrigin) -> Bool {
    origin.protocol == "app" && origin.host == "localhost"
  }

  /// Over what is shown already, since a second one is not shown otherwise.
  private func show(_ one: UIViewController) {
    var top: UIViewController = self
    while let next = top.presentedViewController, !next.isBeingDismissed { top = next }
    // An iPad shows some of them as a bubble, which has to come out of somewhere
    one.popoverPresentationController?.sourceView = view
    one.popoverPresentationController?.sourceRect = CGRect(
      x: view.bounds.midX, y: view.bounds.midY, width: 0, height: 0)
    top.present(one, animated: true)
  }
}

extension PageController: WKNavigationDelegate {
  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    let isInside = action.targetFrame?.isMainFrame == false
    guard let address = action.request.url, !isInside, !isOwn(address),
      !["about", "blob", "data"].contains(address.scheme)
    else {
      decisionHandler(.allow)
      return
    }
    // Links to other sites, `mailto:` and `tel:`
    decisionHandler(.cancel)
    UIApplication.shared.open(address)
  }

  func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
    guard cover.superview != nil else { return }
    let drawn = "await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))"
    web.callAsyncJavaScript(drawn, arguments: [:], in: nil, in: .defaultClient) { [cover] _ in
      cover.removeFromSuperview()
    }
  }

  /// The device ran out of memory, or the page broke its web view. Without this, the screen would stay empty.
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    web.load(URLRequest(url: isOwn(web.url) ? web.url! : Self.start))
  }
}

extension PageController: WKUIDelegate {
  /// There is one window: `target="_blank"` to a page of the app opens in it.
  func webView(
    _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
    for action: WKNavigationAction, windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    if isOwn(action.request.url) { web.load(action.request) }
    return nil
  }

  /// In the language of the device.
  private func word(_ name: String) -> String {
    Bundle(for: UIButton.self).localizedString(forKey: name, value: nil, table: nil)
  }

  func webView(
    _ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
    initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void
  ) {
    let panel = UIAlertController(title: nil, message: message, preferredStyle: .alert)
    panel.addAction(UIAlertAction(title: word("OK"), style: .default) { _ in completionHandler() })
    show(panel)
  }

  func webView(
    _ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
    initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void
  ) {
    let panel = UIAlertController(title: nil, message: message, preferredStyle: .alert)
    panel.addAction(
      UIAlertAction(title: word("Cancel"), style: .cancel) { _ in completionHandler(false) })
    panel.addAction(
      UIAlertAction(title: word("OK"), style: .default) { _ in completionHandler(true) })
    show(panel)
  }

  func webView(
    _ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
    defaultText: String?, initiatedByFrame frame: WKFrameInfo,
    completionHandler: @escaping (String?) -> Void
  ) {
    let panel = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
    panel.addTextField { $0.text = defaultText }
    panel.addAction(
      UIAlertAction(title: word("Cancel"), style: .cancel) { _ in completionHandler(nil) })
    panel.addAction(
      UIAlertAction(title: word("OK"), style: .default) { [weak panel] _ in
        completionHandler(panel?.textFields?.first?.text ?? "")
      })
    show(panel)
  }

  /// The device itself asks the person, with the words of the maker of the app. The web view would ask once more each time.
  func webView(
    _ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
    initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
    decisionHandler: @escaping (WKPermissionDecision) -> Void
  ) {
    let needed: [String]
    switch type {
    case .camera: needed = ["camera"]
    case .microphone: needed = ["microphone"]
    default: needed = ["camera", "microphone"]
    }
    let isAllowed = isOwn(origin) && needed.allSatisfy(about.allow.contains)
    decisionHandler(isAllowed ? .grant : .deny)
  }
}

/// What page.js asks for.
extension PageController: WKScriptMessageHandlerWithReply {
  func userContentController(
    _ controller: WKUserContentController, didReceive message: WKScriptMessage,
    replyHandler: @escaping (Any?, String?) -> Void
  ) {
    // The word is there for the pages of other sites that are shown inside the page, too
    guard message.frameInfo.isMainFrame, isOwn(message.frameInfo.securityOrigin),
      let said = message.body as? [String: Any]
    else {
      replyHandler(nil, "this page cannot ask for anything")
      return
    }
    if said["name"] as? String == "awake", let isOn = said["on"] as? Bool {
      UIApplication.shared.isIdleTimerDisabled = isOn
      replyHandler(true, nil)
    } else if said["name"] as? String == "part", let number = said["of"] as? UInt32,
      let data = said["data"] as? String, let bytes = Data(base64Encoded: data)
    {
      do {
        try add(bytes, to: part(number))
        replyHandler(true, nil)
      } catch {
        try? FileManager.default.removeItem(at: part(number))
        replyHandler(nil, error.localizedDescription)
      }
    } else if said["name"] as? String == "save", let number = said["of"] as? UInt32,
      let name = said["file"] as? String
    {
      save(part(number), name, replyHandler)
    } else if said["name"] as? String == "signIn", let text = said["address"] as? String,
      let address = URL(string: text), ["http", "https"].contains(address.scheme),
      let scheme = said["scheme"] as? String, signing == nil
    {
      signIn(address, scheme, replyHandler)
    } else {
      replyHandler(nil, "the app does not know this")
    }
  }

  /// Shows the page of a service over the app, with what the person is signed in to in Safari.
  private func signIn(
    _ address: URL, _ scheme: String, _ replyHandler: @escaping (Any?, String?) -> Void
  ) {
    var isAnswered = false
    let answer: (URL?, Error?) -> Void = { [weak self] link, error in
      guard !isAnswered else { return }
      isAnswered = true
      self?.signing = nil
      let isClosed = (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin
      if let error, !isClosed {
        replyHandler(nil, error.localizedDescription)
      } else {
        replyHandler(link?.absoluteString ?? false, nil)
      }
    }
    let session = ASWebAuthenticationSession(
      url: address, callbackURLScheme: scheme, completionHandler: answer)
    session.presentationContextProvider = self
    session.prefersEphemeralWebBrowserSession = false
    signing = session
    if !session.start() { answer(nil, URLError(.cannotLoadFromNetwork)) }
  }

  /// Where a file waits until the page has given all of it. The system empties this folder itself.
  private func part(_ number: UInt32) -> URL {
    FileManager.default.temporaryDirectory.appendingPathComponent("okeru-save-\(number)")
  }

  private func add(_ bytes: Data, to part: URL) throws {
    guard FileManager.default.fileExists(atPath: part.path) else { return try bytes.write(to: part) }
    let file = try FileHandle(forWritingTo: part)
    defer { try? file.close() }
    try file.seekToEnd()
    try file.write(contentsOf: bytes)
  }

  private func save(
    _ part: URL, _ name: String, _ replyHandler: @escaping (Any?, String?) -> Void
  ) {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    let last = name.split(separator: "/").last.map(String.init) ?? ""
    let file = folder.appendingPathComponent(["", ".", ".."].contains(last) ? "download" : last)
    do {
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      // A file with nothing in it had no part
      if FileManager.default.fileExists(atPath: part.path) {
        try FileManager.default.moveItem(at: part, to: file)
      } else {
        try Data().write(to: file)
      }
    } catch {
      replyHandler(nil, error.localizedDescription)
      return
    }
    let picker = UIDocumentPickerViewController(forExporting: [file])
    let saving = Saving { [weak self] isSaved in
      try? FileManager.default.removeItem(at: folder)
      self?.saving = nil
      replyHandler(isSaved, nil)
    }
    picker.delegate = saving
    // The picker does not hold it
    self.saving = saving
    show(picker)
  }
}

extension PageController: ASWebAuthenticationPresentationContextProviding {
  func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
    view.window ?? ASPresentationAnchor()
  }
}

/// Tells whether the person put the file somewhere.
private final class Saving: NSObject, UIDocumentPickerDelegate {
  private let done: (Bool) -> Void

  init(done: @escaping (Bool) -> Void) {
    self.done = done
  }
  func documentPicker(_ picker: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    done(true)
  }
  func documentPickerWasCancelled(_ picker: UIDocumentPickerViewController) {
    done(false)
  }
}
