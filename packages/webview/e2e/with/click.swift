// Clicks with the other button of the mouse: `swift click.swift <x> <y>`, from the upper left corner of the screen.
import CoreGraphics
import Foundation

let numbers = CommandLine.arguments.dropFirst().compactMap(Double.init)
let place = CGPoint(x: numbers[0], y: numbers[1])
for kind in [CGEventType.mouseMoved, .rightMouseDown, .rightMouseUp] {
  CGEvent(mouseEventSource: nil, mouseType: kind, mouseCursorPosition: place, mouseButton: .right)?
    .post(tap: .cghidEventTap)
  Thread.sleep(forTimeInterval: 0.2)
}
