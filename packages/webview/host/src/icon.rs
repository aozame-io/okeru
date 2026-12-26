//! The picture of a window, from an icon of the web app.

use std::io::Cursor;
use std::path::Path;

use png::Transformations;
use tao::window::Icon;

/// The small one that `src/index.ts` laid beside the window: to read a large one takes longer than all else before the window is there.
pub fn beside(folder: &Path) -> Option<Icon> {
    decoded(&std::fs::read(folder.join("icon.png")).ok()?)
}
/// A PNG file as the picture of a window; none for one that cannot be read. A Mac takes it from the app instead.
fn decoded(file: &[u8]) -> Option<Icon> {
    let mut decoder = png::Decoder::new(Cursor::new(file));
    decoder.set_transformations(Transformations::ALPHA | Transformations::normalize_to_color8());
    let mut reader = decoder.read_info().ok()?;
    let mut pixels = vec![0; reader.output_buffer_size()?];
    let info = reader.next_frame(&mut pixels).ok()?;
    pixels.truncate(info.buffer_size());
    let rgba = match info.color_type {
        png::ColorType::Rgba => pixels,
        png::ColorType::GrayscaleAlpha => pixels
            .chunks(2)
            .flat_map(|one| [one[0], one[0], one[0], one[1]])
            .collect(),
        _ => return None,
    };
    Icon::from_rgba(rgba, info.width, info.height).ok()
}
