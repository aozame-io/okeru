// Shows a small window, takes the files that are named from it and drops them at x, y: only a program with a window can begin a drag.
import AppKit

let arguments = CommandLine.arguments.dropFirst()
let to = CGPoint(x: Double(arguments[1])!, y: Double(arguments[2])!)
let files = arguments.dropFirst(2).map { URL(fileURLWithPath: $0) }
let from = CGPoint(x: 90, y: 110)

final class Source: NSView, NSDraggingSource {
  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
  func draggingSession(
    _ session: NSDraggingSession, sourceOperationMaskFor context: NSDraggingContext
  ) -> NSDragOperation { .copy }
  func draggingSession(
    _ session: NSDraggingSession, endedAt point: NSPoint, operation: NSDragOperation
  ) { print("dropped: \(operation.rawValue)") }
  override func mouseDown(with event: NSEvent) {
    print("begins")
    let items = files.map { file in
      let item = NSDraggingItem(pasteboardWriter: file as NSURL)
      item.setDraggingFrame(bounds, contents: NSWorkspace.shared.icon(forFile: file.path))
      return item
    }
    beginDraggingSession(with: items, event: event, source: self)
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let height = NSScreen.screens[0].frame.height
let window = NSWindow(
  contentRect: NSRect(x: 20, y: height - 190, width: 150, height: 150),
  styleMask: .borderless, backing: .buffered, defer: false)
window.level = .floating
window.contentView = Source()
window.orderFrontRegardless()

func post(_ type: CGEventType, _ at: CGPoint) {
  CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: at, mouseButton: .left)!
    .post(tap: .cghidEventTap)
  usleep(150_000)
}
Thread.detachNewThread {
  sleep(2)
  post(.mouseMoved, from)
  post(.leftMouseDown, from)
  for step in 1...12 {
    let part = Double(step) / 12
    post(
      .leftMouseDragged,
      CGPoint(x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part))
  }
  sleep(1)
  post(.leftMouseUp, to)
  sleep(2)
  exit(0)
}
app.run()
