import Foundation
import WebKit

/// The built web app, as the page asks for it. The same rules are in PageFiles.java, and in the window for computers.
final class PageFiles: NSObject, WKURLSchemeHandler {
  private let folder = Bundle.main.bundleURL.appendingPathComponent("page", isDirectory: true)
  private let types: [String: String]

  init(types: [String: String]) {
    self.types = types
  }

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    guard let address = task.request.url, let file = find(address),
      let bytes = try? Data(contentsOf: file, options: .mappedIfSafe)
    else {
      answer(task, 404, [:], Data())
      return
    }
    let type = types[file.pathExtension.lowercased()] ?? "application/octet-stream"
    var headers = [
      "Content-Type": type.hasPrefix("text/") ? "\(type); charset=utf-8" : type,
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-cache",
    ]
    guard let part = part(of: task.request.value(forHTTPHeaderField: "Range"), bytes.count) else {
      answer(task, 200, headers, bytes)
      return
    }
    if part.isEmpty {
      headers["Content-Range"] = "bytes */\(bytes.count)"
      answer(task, 416, headers, Data())
      return
    }
    headers["Content-Range"] = "bytes \(part.lowerBound)-\(part.upperBound - 1)/\(bytes.count)"
    answer(task, 206, headers, bytes.subdata(in: part))
  }

  /// Every answer is whole when it begins, so there is nothing to stop.
  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

  private func answer(
    _ task: WKURLSchemeTask, _ status: Int, _ headers: [String: String], _ bytes: Data
  ) {
    guard let address = task.request.url,
      let response = HTTPURLResponse(
        url: address, statusCode: status, httpVersion: "HTTP/1.1",
        headerFields: headers.merging(["Content-Length": String(bytes.count)]) { one, _ in one })
    else { return }
    task.didReceive(response)
    task.didReceive(bytes)
    task.didFinish()
  }

  private func find(_ address: URL) -> URL? {
    guard address.host == "localhost" else { return nil }
    let parts = address.path.split(separator: "/").map(String.init)
    if parts.contains("..") || parts.contains(".") { return nil }
    let path = parts.reduce(folder) { $0.appendingPathComponent($1) }
    let start = path.appendingPathComponent("index.html")
    // As hosts of web pages do it: `about` is `about.html` or `about/index.html`, and an app that has its addresses only in
    // its own code (`/items/3`) begins with its first page. A file that is missing stays missing
    if isFile(path) { return path }
    if isFile(start) { return start }
    if parts.last?.contains(".") == true || address.path.hasSuffix("/") { return nil }
    let named = path.appendingPathExtension("html")
    if isFile(named) { return named }
    let first = folder.appendingPathComponent("index.html")
    return isFile(first) ? first : nil
  }

  private func isFile(_ path: URL) -> Bool {
    var isFolder: ObjCBool = false
    return FileManager.default.fileExists(atPath: path.path, isDirectory: &isFolder)
      && !isFolder.boolValue
  }

  /// `bytes=0-99`, `bytes=100-` or `bytes=-50`. Nothing for what is to be answered with the whole file.
  private func part(of range: String?, _ whole: Int) -> Range<Int>? {
    guard let range, range.hasPrefix("bytes=") else { return nil }
    let ends = range.dropFirst("bytes=".count).split(
      separator: "-", maxSplits: 1, omittingEmptySubsequences: false)
    guard ends.count == 2 else { return nil }
    if ends[0].isEmpty {
      guard let length = UInt32(ends[1]) else { return nil }
      return max(0, whole - Int(length))..<whole
    }
    guard let from = UInt32(ends[0]) else { return nil }
    guard ends[1].isEmpty || UInt32(ends[1]) != nil else { return nil }
    let end = UInt32(ends[1]).map { min(whole, Int($0) + 1) } ?? whole
    return Int(from) < end ? Int(from)..<end : 0..<0
  }
}
