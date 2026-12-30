use super::*;

fn dot(colour: [u8; 3]) -> RgbaImage {
    let [r, g, b] = colour;
    RgbaImage::from_pixel(1, 1, Rgba([r, g, b, 200]))
}

fn after(colour: [u8; 3], look: Look) -> [u8; 4] {
    apply(&dot(colour), look).0.get_pixel(0, 0).0
}

#[test]
fn nothing_changes_at_zero() {
    assert_eq!(after([1, 128, 254], Look::default()), [1, 128, 254, 200]);
}

#[test]
fn does_not_wrap_around() {
    let light = |light| Look {
        light,
        ..Look::default()
    };
    assert_eq!(after([250, 250, 250], light(100.0)), [255, 255, 255, 200]);
    assert_eq!(after([5, 5, 5], light(-100.0)), [0, 0, 0, 200]);
}

#[test]
fn no_colour_is_grey() {
    let look = Look {
        colour: -100.0,
        ..Look::default()
    };
    let [r, g, b, _] = after([200, 40, 90], look);
    assert_eq!((r, g), (g, b));
}

#[test]
fn warm_is_red() {
    let look = Look {
        warmth: 50.0,
        ..Look::default()
    };
    assert_eq!(after([100, 100, 100], look), [120, 100, 80, 200]);
}

#[test]
fn every_dot_is_counted_once() {
    let (_, bars) = apply(&sample(30, 20), Look::default());
    assert_eq!(bars.iter().sum::<u32>(), 600);
}
