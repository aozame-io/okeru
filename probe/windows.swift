import CoreGraphics
let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as! [[String: Any]]
for w in all where (w["kCGWindowLayer"] as? Int) == 0 { print(w["kCGWindowOwnerName"] ?? "", w["kCGWindowBounds"] ?? "") }
