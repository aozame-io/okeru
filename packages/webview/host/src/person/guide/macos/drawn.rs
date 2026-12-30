//! What the guide is drawn with.
use objc2::rc::Retained;
use objc2::{MainThreadMarker, MainThreadOnly as _};
use objc2_app_kit::{
    NSApplication, NSBox, NSBoxType, NSColor, NSFont, NSImageView, NSTextField, NSTitlePosition,
    NSView,
};
use objc2_foundation::{NSPoint, NSRect, NSSize, NSString};

use super::{Begun, ICON, INSIDE, WIDTH};
use crate::names::Color;

pub(super) fn rect(x: f64, y: f64, width: f64, height: f64) -> NSRect {
    NSRect::new(NSPoint::new(x, y), NSSize::new(width, height))
}

/// From `#d92d20`, which has been looked at.
pub(super) fn dots(color: &Color) -> (f64, f64, f64) {
    let one = |from: usize| {
        let two = color.as_ref().get(from..from + 2).unwrap_or_default();
        f64::from(u8::from_str_radix(two, 16).unwrap_or(0)) / 255.0
    };
    (one(1), one(3), one(5))
}

/// Whether black is easier to read on it than white is.
pub(super) fn is_light((red, green, blue): (f64, f64, f64)) -> bool {
    let bright = |part: f64| part.powf(2.2);
    0.2126 * bright(red) + 0.7152 * bright(green) + 0.0722 * bright(blue) > 0.18
}

pub(super) fn plain_box(thread: MainThreadMarker) -> Retained<NSBox> {
    let one = NSBox::new(thread);
    one.setBoxType(NSBoxType::Custom);
    one.setTitlePosition(NSTitlePosition::NoTitle);
    one.setContentViewMargins(NSSize::new(0.0, 0.0));
    one.setFillColor(&NSColor::clearColor());
    one
}

/// The icon and the name of the app, so that nobody takes it for a part of the settings, and what it says. Gives how high it is.
pub(super) fn fill(
    text: &NSBox,
    begun: &Begun<'_>,
    steps: &str,
    ink: &NSColor,
    thread: MainThreadMarker,
) -> f64 {
    let wide = 2.0_f64.mul_add(-INSIDE, WIDTH);
    let line = |words: &str, font: &NSFont, wide: f64| {
        let line = NSTextField::wrappingLabelWithString(&NSString::from_str(words), thread);
        line.setFont(Some(font));
        line.setTextColor(Some(ink));
        line.setSelectable(false);
        let height = line.sizeThatFits(NSSize::new(wide, 10_000.0)).height.ceil();
        (line, wide, height)
    };
    let name = line(
        begun.name.as_ref(),
        &NSFont::boldSystemFontOfSize(14.0),
        wide - ICON - 10.0,
    );
    let font = NSFont::systemFontOfSize(13.0);
    let reason = begun.look.text.as_ref().map(AsRef::as_ref);
    let lines = reason
        .filter(|reason| !reason.is_empty())
        .into_iter()
        .chain([steps])
        .map(|words| line(words, &font, wide));
    let lines: Vec<_> = lines.collect();
    let head = name.2.max(ICON);
    let height = lines
        .iter()
        .fold(2.0_f64.mul_add(INSIDE, head), |all, line| {
            all + 10.0 + line.2
        });
    let all = NSView::initWithFrame(NSView::alloc(thread), rect(0.0, 0.0, WIDTH, height));
    let icon = NSApplication::sharedApplication(thread).applicationIconImage();
    if let Some(icon) = icon {
        let picture = NSImageView::imageViewWithImage(&icon, thread);
        picture.setFrame(rect(INSIDE, height - INSIDE - ICON, ICON, ICON));
        all.addSubview(&picture);
    }
    let (label, wide, high) = name;
    let middle = f64::midpoint(head, high);
    label.setFrame(rect(
        INSIDE + ICON + 10.0,
        height - INSIDE - middle,
        wide,
        high,
    ));
    all.addSubview(&label);
    let mut down = INSIDE + head;
    for (label, wide, high) in lines {
        down += 10.0 + high;
        label.setFrame(rect(INSIDE, height - down, wide, high));
        all.addSubview(&label);
    }
    text.setContentView(Some(&all));
    height
}
