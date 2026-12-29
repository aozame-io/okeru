// Presses the mouse at one place and lets it go at another: `swift mouse.swift <x> <y> <x> <y> <times>`.
import CoreGraphics
import Foundation

let at = CommandLine.arguments.dropFirst().compactMap(Double.init)
let from = CGPoint(x: at[0], y: at[1])
let to = CGPoint(x: at[2], y: at[3])
func send(_ type: CGEventType, _ place: CGPoint, _ count: Int64) {
  let event = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: place, mouseButton: .left)
  event?.setIntegerValueField(.mouseEventClickState, value: count)
  event?.post(tap: .cghidEventTap)
  usleep(60_000)
}
send(.mouseMoved, from, 0)
usleep(300_000)
for count in 1...Int64(at[4]) {
  send(.leftMouseDown, from, count)
  if from != to {
    usleep(300_000)
    for step in 1...10 {
      let part = Double(step) / 10
      send(.leftMouseDragged, CGPoint(x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part), count)
    }
  }
  send(.leftMouseUp, to, count)
}
