import Foundation
import WebKit

/// While the app is being made: what the page asks for comes from the Vite of its maker. The finished app has another PageFiles.
final class PageFiles: NSObject, WKURLSchemeHandler {
  private static let server = URL(string: "http://127.0.0.1:0")!
  private var session: URLSession!
  /// What the page still waits for. All of it is on the main thread.
  private var waiting: [Int: WKURLSchemeTask] = [:]

  init(types: [String: String]) {
    super.init()
    let settings = URLSessionConfiguration.ephemeral
    settings.requestCachePolicy = .reloadIgnoringLocalCacheData
    settings.httpMaximumConnectionsPerHost = 16
    // An answer that goes on, such as events of the server, may say nothing for long
    settings.timeoutIntervalForRequest = 3600
    // A phone refuses the first at once, while it still asks the person about the local network
    settings.waitsForConnectivity = Self.server.host != "127.0.0.1"
    session = URLSession(configuration: settings, delegate: self, delegateQueue: .main)
  }

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    guard let address = task.request.url,
      var parts = URLComponents(url: address, resolvingAgainstBaseURL: false)
    else { return }
    parts.scheme = Self.server.scheme
    parts.host = Self.server.host
    parts.port = Self.server.port
    // From a phone, the way in is a secret
    parts.percentEncodedPath = Self.server.path + parts.percentEncodedPath
    var request = task.request
    request.url = parts.url
    // The web view keeps nothing that could still be right
    request.setValue(nil, forHTTPHeaderField: "If-None-Match")
    request.setValue(nil, forHTTPHeaderField: "If-Modified-Since")
    let asked = session.dataTask(with: request)
    waiting[asked.taskIdentifier] = task
    asked.resume()
  }

  /// The web view breaks when it is told more of this one.
  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
    guard let number = waiting.first(where: { $0.value === task })?.key else { return }
    waiting[number] = nil
    session.getAllTasks { all in all.first { $0.taskIdentifier == number }?.cancel() }
  }
}

extension PageFiles: URLSessionDataDelegate {
  /// Time to answer what the phone asks. Then the page says what is wrong, rather than nothing.
  func urlSession(_ session: URLSession, taskIsWaitingForConnectivity task: URLSessionTask) {
    DispatchQueue.main.asyncAfter(deadline: .now() + 30) {
      if task.state == .running, task.countOfBytesSent == 0, task.response == nil { task.cancel() }
    }
  }

  func urlSession(
    _ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
  ) {
    guard let task = waiting[dataTask.taskIdentifier], let address = task.request.url,
      let response = response as? HTTPURLResponse
    else {
      completionHandler(.cancel)
      return
    }
    // It is unpacked already, and then has another length
    let left = ["content-encoding", "content-length", "transfer-encoding"]
    var headers: [String: String] = [:]
    for (name, value) in response.allHeaderFields {
      if let name = name as? String, !left.contains(name.lowercased()) { headers[name] = "\(value)" }
    }
    task.didReceive(
      HTTPURLResponse(
        url: address, statusCode: response.statusCode, httpVersion: "HTTP/1.1",
        headerFields: headers)!)
    completionHandler(.allow)
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    waiting[dataTask.taskIdentifier]?.didReceive(data)
  }

  func urlSession(
    _ session: URLSession, task asked: URLSessionTask, didCompleteWithError error: Error?
  ) {
    guard let task = waiting.removeValue(forKey: asked.taskIdentifier) else { return }
    guard let error else {
      task.didFinish()
      return
    }
    guard asked.response == nil, let address = task.request.url else {
      task.didFailWithError(error)
      return
    }
    task.didReceive(
      HTTPURLResponse(
        url: address, statusCode: 502, httpVersion: "HTTP/1.1",
        headerFields: ["Content-Type": "text/plain; charset=utf-8"])!)
    task.didReceive(
      Data(
        (Self.server.host == "127.0.0.1"
          ? "Your computer does not answer. Run this again there: bunx @okeru/mobile dev iphone"
          : "Your computer does not answer. It has to be in the same Wi-Fi, and this app has to be allowed in Settings > Privacy & Security > Local Network. Then run dev again there.")
          .utf8))
    task.didFinish()
  }
}
