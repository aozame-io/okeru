// Chooses an entry of the menu of a file, as the Finder does: `swift service.swift <entry> <file>`.
import AppKit

let entry = CommandLine.arguments[1]
let file = NSURL(fileURLWithPath: CommandLine.arguments[2])
NSUpdateDynamicServices()
let board = NSPasteboard.withUniqueName()
board.clearContents()
board.writeObjects([file])
let isDone = NSPerformService(entry, board)
print(isDone)
exit(isDone ? 0 : 1)
