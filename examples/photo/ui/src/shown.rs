//! 写真を画面に描く。
use image::RgbaImage;
use leptos::html::Canvas;
use leptos::prelude::*;
use wasm_bindgen::{Clamped, JsCast as _};
use web_sys::{CanvasRenderingContext2d, HtmlCanvasElement, ImageData};

use super::Photo;
use super::edit::{BARS, Look, apply};

/// 写真と、明るさの分布と、かかった時間。
#[expect(clippy::absolute_paths, reason = "`view!` が書くコードの分")]
#[component]
pub(super) fn Shown(
    photo: RwSignal<Photo, LocalStorage>,
    look: RwSignal<Look>,
    is_before: RwSignal<bool>,
) -> impl IntoView {
    let canvas = NodeRef::<Canvas>::new();
    let bars = RwSignal::new([0; BARS]);
    let took = RwSignal::new(0.0);
    Effect::new(move || {
        let Some(canvas) = canvas.get() else { return };
        let look = if is_before.get() {
            Look::default()
        } else {
            look.get()
        };
        let from = now();
        let (picture, new) = photo.with(|photo| apply(&photo.shown, look));
        paint(&canvas, &picture);
        took.set(now() - from);
        bars.set(new);
    });
    let hill = move || {
        let bars = bars.get();
        let most = f64::from(*bars.iter().max().unwrap_or(&1)).max(1.0);
        let line = bars.iter().enumerate().map(|(at, &count)| {
            format!(
                "L{at} {:.2}",
                24.0 - (f64::from(count) / most).sqrt() * 24.0
            )
        });
        format!("M0 24{}L{} 24Z", line.collect::<String>(), BARS - 1)
    };
    view! {
        <figure>
            <canvas node_ref=canvas role="img" aria-label="写真"></canvas>
        </figure>
        <footer>
            <span>
                {move || {
                    let (width, height) = photo.with(|photo| photo.whole.dimensions());
                    format!("{width} × {height}")
                }}
            </span>
            <span id="took">{move || format!("描くのに {:.1} ミリ秒", took.get())}</span>
            <svg
                viewBox=format!("0 0 {} 24", BARS - 1)
                preserveAspectRatio="none"
                role="img"
                aria-label="明るさの分布"
            >
                <path d=hill></path>
            </svg>
        </footer>
    }
}

fn now() -> f64 {
    window().performance().map_or(0.0, |clock| clock.now())
}

fn paint(canvas: &HtmlCanvasElement, picture: &RgbaImage) {
    let (width, height) = picture.dimensions();
    if (canvas.width(), canvas.height()) != (width, height) {
        canvas.set_width(width);
        canvas.set_height(height);
    }
    let brush = canvas.get_context("2d").ok().flatten();
    let brush = brush.and_then(|brush| brush.dyn_into::<CanvasRenderingContext2d>().ok());
    let dots = ImageData::new_with_u8_clamped_array_and_sh(Clamped(picture), width, height);
    if let (Some(brush), Ok(dots)) = (brush, dots) {
        // 大きさは合わせてあるので、失敗しない
        let _ = brush.put_image_data(&dots, 0.0, 0.0);
    }
}
