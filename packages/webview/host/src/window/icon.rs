//! The picture of a window, from an icon of the web app.
use std::fs;
use std::io::Cursor;
use std::path::Path;

use png::Transformations;
use tao::window::Icon;

/// The small one that `src/index.ts` laid beside the window: to read a large one takes longer than all else before the window is there.
/// A Mac takes it from the app instead.
pub fn beside(folder: &Path) -> Option<Icon> {
    let (width, height, dots) = dots(&file_beside(folder)?)?;
    Icon::from_rgba(dots, width, height).ok()
}

pub fn file_beside(folder: &Path) -> Option<Vec<u8>> {
    fs::read(folder.join("icon.png")).ok()
}

/// The width, the height and the dots of a PNG file: red, green, blue and how much of it is seen. None for one that cannot be read.
pub fn dots(file: &[u8]) -> Option<(u32, u32, Vec<u8>)> {
    let mut decoder = png::Decoder::new(Cursor::new(file));
    decoder.set_transformations(Transformations::ALPHA | Transformations::normalize_to_color8());
    let mut reader = decoder.read_info().ok()?;
    let mut pixels = vec![0; reader.output_buffer_size()?];
    let info = reader.next_frame(&mut pixels).ok()?;
    pixels.truncate(info.buffer_size());
    let rgba = match info.color_type {
        png::ColorType::Rgba => pixels,
        png::ColorType::GrayscaleAlpha => pixels
            .as_chunks()
            .0
            .iter()
            .flat_map(|&[grey, alpha]| [grey, grey, grey, alpha])
            .collect(),
        // The decoder was told to give none of these
        png::ColorType::Grayscale | png::ColorType::Rgb | png::ColorType::Indexed => return None,
    };
    Some((info.width, info.height, rgba))
}
