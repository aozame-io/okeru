//! 写真の計算。画面のことは何も知らない。
use image::{Rgba, RgbaImage};

/// どう直すか。どれも -100〜100 で、0 は元のまま。
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Look {
    pub light: f32,
    pub contrast: f32,
    pub colour: f32,
    pub warmth: f32,
}

/// 明るさの分布の棒の数。
pub const BARS: usize = 64;

/// 直した写真と、その明るさの分布。スライダーを動かすたびに全部の点を通るので、速い整数で計算する。
#[expect(
    clippy::indexing_slicing,
    reason = "u8 は 256 個の表から外れず、棒は 0〜255 を割った番号。全部の点を通るので、確かめ直さない"
)]
pub fn apply(photo: &RgbaImage, look: Look) -> (RgbaImage, [u32; BARS]) {
    let gain = (look.contrast / 100.0).exp2();
    // 256 通りしかないので、先に全部計算しておく
    let table = |shift: f32| -> [i32; 256] {
        std::array::from_fn(|value| {
            #[expect(clippy::cast_precision_loss, reason = "255 までしか無い")]
            let value = value as f32;
            whole((value - 128.0) * gain + 128.0 + look.light + shift)
        })
    };
    let warm = look.warmth * 0.4;
    let (red, green, blue) = (table(warm), table(0.0), table(-warm));
    let colour = whole(256.0 + look.colour * 2.56);
    let mut bars = [0; BARS];
    let mut out = photo.clone();
    for Rgba([r, g, b, _]) in out.pixels_mut() {
        let now = [
            red[usize::from(*r)],
            green[usize::from(*g)],
            blue[usize::from(*b)],
        ];
        // 目に見える明るさは、緑がいちばん効く（足して 256）
        let grey = (now[0] * 54 + now[1] * 183 + now[2] * 19) >> 8;
        [*r, *g, *b] = now.map(|one| level(grey + (((one - grey) * colour) >> 8)));
        bars[usize::from(level(grey)) * BARS / 256] += 1;
    }
    (out, bars)
}
#[expect(clippy::cast_possible_truncation, reason = "大きくても数百")]
fn whole(value: f32) -> i32 {
    value.round() as i32
}
#[expect(clippy::cast_sign_loss, reason = "先に 0〜255 に収める")]
fn level(value: i32) -> u8 {
    value.clamp(0, 255) as u8
}

/// 初めに出す見本。夕焼けの湖を計算で描く。
#[expect(clippy::cast_precision_loss, reason = "写真の大きさは小さい")]
#[expect(
    clippy::many_single_char_names,
    reason = "点の場所と色の、ふつうの名前"
)]
pub fn sample(width: u32, height: u32) -> RgbaImage {
    let mix = |from: [f32; 3], to: [f32; 3], at: f32| -> [f32; 3] {
        let at = at.clamp(0.0, 1.0);
        let ([a, b, c], [d, e, f]) = (from, to);
        [(a, d), (b, e), (c, f)].map(|(from, to)| from + (to - from) * at)
    };
    let sky = |x: f32, y: f32| {
        let base = if y < 0.35 {
            mix([52.0, 62.0, 118.0], [214.0, 126.0, 128.0], y / 0.35)
        } else {
            mix(
                [214.0, 126.0, 128.0],
                [255.0, 206.0, 138.0],
                (y - 0.35) / 0.25,
            )
        };
        let far = ((x - 0.68) * 1.5).hypot(y - 0.44);
        let glow = mix(base, [255.0, 232.0, 180.0], (-far * 7.0).exp() * 0.9);
        mix(glow, [255.0, 248.0, 224.0], (0.052 - far) * 400.0)
    };
    let ridge = |x: f32, seed: f32, rough: f32| {
        ((x * 5.0 + seed).sin() * 0.5
            + (x * 13.0 + seed * 2.0).sin() * 0.25
            + (x * 37.0 + seed * 3.0).sin() * 0.08)
            * rough
    };
    let land = |x: f32, y: f32| {
        let hills = [
            (0.50, 0.075, 1.3, [150.0, 98.0, 124.0]),
            (0.555, 0.055, 4.1, [98.0, 66.0, 100.0]),
            (0.60, 0.035, 7.7, [50.0, 40.0, 72.0]),
        ];
        hills
            .into_iter()
            .rev()
            .find(|&(top, rough, seed, _)| y > top - ridge(x, seed, rough))
            .map_or_else(
                || sky(x, y),
                |(top, _, _, colour)| mix(colour, [236.0, 160.0, 134.0], (y - top) * 1.6),
            )
    };
    RgbaImage::from_fn(width, height, |x, y| {
        let (x, y) = (x as f32 / width as f32, y as f32 / height as f32);
        let shore = 0.64;
        let [r, g, b] = if y < shore {
            land(x, y)
        } else {
            // 水には、上の景色が波で揺れて映る
            let deep = (y - shore) / (1.0 - shore);
            let wave = (y * 420.0 / (1.0 + deep * 2.0) + (x * 9.0).sin() * 2.0).sin();
            let seen = land(
                x + wave * (0.004 + deep * 0.012),
                shore - (y - shore) * 1.35,
            );
            mix(seen, [30.0, 34.0, 74.0], deep * 0.6 + 0.18 + wave * 0.05)
        };
        #[expect(
            clippy::cast_possible_truncation,
            clippy::cast_sign_loss,
            reason = "0〜255 の色"
        )]
        Rgba([r as u8, g as u8, b as u8, 255])
    })
}

#[cfg(test)]
mod tests {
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
}
