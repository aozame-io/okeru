// Says where the windows are that belong to the settings and to the app of this process, from the top left corner of the first screen.
import AppKit

let own = Int(CommandLine.arguments[1])!
let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], 0) as! [[String: Any]]
func bounds(_ isIt: ([String: Any]) -> Bool) -> [Any] {
  all.filter(isIt).map { $0["kCGWindowBounds"]! }
}
let settings = NSRunningApplication.runningApplications(
  withBundleIdentifier: "com.apple.systempreferences"
).first.map { Int($0.processIdentifier) }
let said: [String: Any] = [
  "front": NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? "",
  "screen": NSScreen.screens[0].frame.debugDescription,
  "settings": bounds { $0["kCGWindowOwnerPID"] as? Int == settings && $0["kCGWindowLayer"] as? Int == 0 },
  "guide": bounds { $0["kCGWindowOwnerPID"] as? Int == own && $0["kCGWindowLayer"] as? Int == 3 },
]
print(String(data: try! JSONSerialization.data(withJSONObject: said), encoding: .utf8)!)
