import Carbon
import Foundation
func reg(_ code: Int, _ mods: Int, _ options: Int, _ id: UInt32) -> (OSStatus, EventHotKeyRef?) {
  var ref: EventHotKeyRef?
  let s = RegisterEventHotKey(UInt32(code), UInt32(mods), EventHotKeyID(signature: 1, id: id), GetApplicationEventTarget(), OptionBits(options), &ref)
  return (s, ref)
}
let args = CommandLine.arguments
if args.count > 1 {
  print("holder", args[1], reg(kVK_ANSI_8, cmdKey | shiftKey, args[1] == "exclusive" ? 1 : 0, 9).0)
  fflush(stdout); sleep(8); exit(0)
}
var spec = [EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))]
InstallEventHandler(GetApplicationEventTarget(), { _, event, _ in
  var id = EventHotKeyID()
  GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), nil, MemoryLayout<EventHotKeyID>.size, nil, &id)
  print("PRESSED id", id.id); return noErr
}, 1, &spec, nil, nil)
for how in ["plain", "exclusive"] {
  let p = Process(); p.executableURL = URL(fileURLWithPath: args[0]); p.arguments = [how]; try! p.run(); sleep(3)
  for o in [1, 0] {
    let (s, r) = reg(kVK_ANSI_8, cmdKey | shiftKey, o, 1)
    print("other holds \(how); options \(o) ->", s); if let r { UnregisterEventHotKey(r) }
  }
  p.waitUntilExit()
}
var all: Unmanaged<CFArray>?
print("copy", CopySymbolicHotKeys(&all))
let list = all!.takeRetainedValue() as! [[String: Any]]
print("count", list.count, "enabled", list.filter { ($0["kHISymbolicHotKeyEnabled"] as? Bool) == true }.count)
print(list.filter { ($0["kHISymbolicHotKeyEnabled"] as? Bool) == true }.map { "\($0["kHISymbolicHotKeyCode"]!)/\($0["kHISymbolicHotKeyModifiers"]!)" })
print(list[0])
let r1 = reg(kVK_Space, cmdKey, 1, 2), r2 = reg(kVK_ANSI_4, cmdKey | shiftKey, 1, 3), r3 = reg(kVK_ANSI_7, cmdKey | shiftKey, 1, 4), r4 = reg(kVK_F11, 0, 1, 5)
print("cmd+space", r1.0, "cmd+shift+4", r2.0, "cmd+shift+7 (control)", r3.0, "f11", r4.0)
func press(_ s: String) {
  print("press", s)
  let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/bin/osascript"); p.arguments = ["-e", "tell application \"System Events\" to key code \(s)"]; try! p.run()
  let end = Date().addingTimeInterval(4)
  while Date() < end { RunCurrentEventLoop(0.1) }
}
press("26 using {command down, shift down}"); press("49 using {command down}"); press("21 using {command down, shift down}"); press("103")
fflush(stdout)
