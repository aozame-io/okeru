// Shows a small window, takes the files that are named from it and drops them at x, y: only a program with a window can begin a drag.
import AppKit

let arguments = CommandLine.arguments.dropFirst()
let to = CGPoint(x: Double(arguments[1])!, y: Double(arguments[2])!)
let files = arguments.dropFirst(2).map { URL(fileURLWithPath: $0) }
let from = CGPoint(x: 90, y: 110)
/// How far the system has come with it, for a slow computer begins long after the button is down.
let began = DispatchSemaphore(value: 0)
let ended = DispatchSemaphore(value: 0)
final class Last { var operation: UInt = 0 }
let last = Last()

final class Source: NSView, NSDraggingSource {
  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
  func draggingSession(
    _ session: NSDraggingSession, sourceOperationMaskFor context: NSDraggingContext
  ) -> NSDragOperation { .copy }
  func draggingSession(_ session: NSDraggingSession, willBeginAt point: NSPoint) {
    began.signal()
  }
  func draggingSession(
    _ session: NSDraggingSession, endedAt point: NSPoint, operation: NSDragOperation
  ) {
    print("dropped: \(operation.rawValue)")
    last.operation = operation.rawValue
    ended.signal()
  }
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
/// Whether somebody took them.
func drag() -> Bool {
  post(.mouseMoved, from)
  post(.leftMouseDown, from)
  if began.wait(timeout: .now() + 10) == .timedOut {
    print("it does not begin")
    post(.leftMouseUp, from)
    return false
  }
  for step in 1...12 {
    let part = Double(step) / 12
    post(
      .leftMouseDragged,
      CGPoint(x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part))
  }
  sleep(1)
  post(.leftMouseDragged, CGPoint(x: to.x + 2, y: to.y + 2))
  sleep(1)
  post(.leftMouseUp, to)
  if ended.wait(timeout: .now() + 10) == .timedOut {
    print("it does not end")
    return false
  }
  return last.operation != 0
}
Thread.detachNewThread {
  sleep(2)
  for _ in 1...3 { if drag() { break } }
  sleep(2)
  exit(0)
}
app.run()
