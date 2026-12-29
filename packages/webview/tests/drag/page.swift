// Drags what lies in a page at one place to another, as a person does: x y x y, and `escape` for one who gives it up.
import CoreGraphics
import Foundation

let numbers = CommandLine.arguments.dropFirst().prefix(4).map { Double($0)! }
let from = CGPoint(x: numbers[0], y: numbers[1])
let to = CGPoint(x: numbers[2], y: numbers[3])

func post(_ type: CGEventType, _ at: CGPoint) {
  CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: at, mouseButton: .left)!
    .post(tap: .cghidEventTap)
  usleep(150_000)
}
post(.mouseMoved, from)
// Another window may be in front. On a Mac the first press then only brings this one there, and the page does not hear of it
post(.leftMouseDown, from)
post(.leftMouseUp, from)
sleep(1)
post(.leftMouseDown, from)
// The page begins the drag only after the mouse has gone some way
for step in 1...4 { post(.leftMouseDragged, CGPoint(x: from.x + Double(step) * 5, y: from.y)) }
sleep(1)
for step in 1...12 {
  let part = Double(step) / 12
  post(
    .leftMouseDragged,
    CGPoint(x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part))
}
sleep(1)
post(.leftMouseDragged, to)
if CommandLine.arguments.contains("escape") {
  for isDown in [true, false] {
    CGEvent(keyboardEventSource: nil, virtualKey: 53, keyDown: isDown)!.post(tap: .cghidEventTap)
    usleep(100_000)
  }
  sleep(2)
}
post(.leftMouseUp, to)
sleep(1)
