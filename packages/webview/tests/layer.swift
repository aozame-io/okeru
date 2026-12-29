// On which layer the windows of a program are: `swift layer.swift <pid>`. 0 is where all others are, and higher ones are in front of it.
import CoreGraphics

let pid = Int(CommandLine.arguments[1])
let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID)
for window in all as? [[String: Any]] ?? []
where window[kCGWindowOwnerPID as String] as? Int == pid {
  print(window[kCGWindowLayer as String] as? Int ?? 0)
}
