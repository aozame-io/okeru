import AppKit
// 動いているアプリのアイコンの、いくつかの点の色
for app in NSWorkspace.shared.runningApplications where ["Editor", "Photo"].contains(app.localizedName ?? "") {
  let r = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 128, pixelsHigh: 128, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: r)
  app.icon!.draw(in: NSRect(x: 0, y: 0, width: 128, height: 128))
  print(app.localizedName!, app.activationPolicy.rawValue, [(2, 2), (64, 20), (64, 64), (82, 62)].map { r.colorAt(x: $0.0, y: $0.1)!.description })
}
