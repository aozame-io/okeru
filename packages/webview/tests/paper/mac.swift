// Another app: a window to write in. It keeps what was written in the file that it is given.
import AppKit

final class Paper: NSObject, NSApplicationDelegate, NSTextViewDelegate {
  let file = URL(fileURLWithPath: CommandLine.arguments[1])
  let window = NSWindow(
    contentRect: NSRect(x: 40, y: 200, width: 300, height: 200), styleMask: [.titled, .closable],
    backing: .buffered, defer: false)
  let text = NSTextView(frame: NSRect(x: 0, y: 0, width: 300, height: 200))

  func keep() {
    let said: [String: Any] = ["text": text.string, "ready": true]
    try? JSONSerialization.data(withJSONObject: said).write(to: file, options: .atomic)
  }
  func applicationDidFinishLaunching(_: Notification) {
    // Command+V is a line of the menu, as in every app
    let bar = NSMenu()
    let edit = NSMenuItem()
    bar.addItem(NSMenuItem())
    bar.addItem(edit)
    edit.submenu = NSMenu(title: "Edit")
    edit.submenu?.addItem(
      withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
    NSApp.mainMenu = bar
    text.delegate = self
    window.contentView = text
    window.makeKeyAndOrderFront(nil)
    window.makeFirstResponder(text)
    NSApp.activate(ignoringOtherApps: true)
  }
  func applicationDidBecomeActive(_: Notification) { keep() }
  func textDidChange(_: Notification) { keep() }
}

let paper = Paper()
NSApplication.shared.setActivationPolicy(.regular)
NSApplication.shared.delegate = paper
NSApplication.shared.run()
