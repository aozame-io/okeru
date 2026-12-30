//! 写真の色を直すアプリ。画面は Leptos が作り、写真は canvas に 1 点ずつ描く。
mod edit;
mod files;
mod menu;

use std::rc::Rc;

use image::RgbaImage;
use leptos::ev::DragEvent;
use leptos::html::{Canvas, Input};
use leptos::prelude::*;
use leptos::task::spawn_local;
use wasm_bindgen::prelude::Closure;
use wasm_bindgen::{Clamped, JsCast};
use web_sys::{CanvasRenderingContext2d, File, HtmlCanvasElement, ImageData, MediaQueryListEvent};

use edit::{BARS, Look, apply, sample};

/// 画面に出す写真の、長いほうの辺。大きい写真も、直すのは保存のときまで縮めた写しで済ませる。
const SCREEN: u32 = 1600;

/// 開いている写真。`shown` は画面用に縮めた写し。
#[derive(Clone)]
struct Photo {
    name: String,
    whole: Rc<RgbaImage>,
    shown: Rc<RgbaImage>,
}
impl Photo {
    fn new(name: String, whole: RgbaImage) -> Self {
        let (width, height) = whole.dimensions();
        let whole = Rc::new(whole);
        let shown = if width.max(height) <= SCREEN {
            Rc::clone(&whole)
        } else {
            let small = image::DynamicImage::from((*whole).clone()).thumbnail(SCREEN, SCREEN);
            Rc::new(small.into_rgba8())
        };
        Self { name, whole, shown }
    }
    fn turned(&self) -> Self {
        Self::new(self.name.clone(), image::imageops::rotate90(&*self.whole))
    }
}

/// スライダー 1 本。名前と、`Look` のどこを動かすか。
type Part = (&'static str, fn(&mut Look) -> &mut f32);
const PARTS: [Part; 4] = [
    ("明るさ", |look| &mut look.light),
    ("コントラスト", |look| &mut look.contrast),
    ("鮮やかさ", |look| &mut look.colour),
    ("暖かさ", |look| &mut look.warmth),
];
const fn look(light: f32, contrast: f32, colour: f32, warmth: f32) -> Look {
    Look {
        light,
        contrast,
        colour,
        warmth,
    }
}
const READY: [(&str, Look); 4] = [
    ("くっきり", look(4.0, 28.0, 24.0, 0.0)),
    ("夕暮れ", look(-4.0, 10.0, 18.0, 46.0)),
    ("ひんやり", look(6.0, 6.0, -18.0, -42.0)),
    ("白黒", look(2.0, 24.0, -100.0, 0.0)),
];

fn main() {
    console_error_panic_hook::set_once();
    follow_theme();
    leptos::mount::mount_to_body(App);
}

/// Najimu の色を、OS の明るい・暗いに合わせる。Najimu の部品（JavaScript）なら `UiProvider` がすること。
fn follow_theme() {
    let Ok(Some(dark)) = window().match_media("(prefers-color-scheme: dark)") else {
        return;
    };
    let set = move |is_dark: bool| {
        if let Some(root) = document().document_element() {
            // 決まった名前なので、断られない
            let _ = root.set_attribute("data-najimu-theme", if is_dark { "dark" } else { "light" });
        }
    };
    set(dark.matches());
    let changed = Closure::<dyn Fn(MediaQueryListEvent)>::new(move |event: MediaQueryListEvent| {
        set(event.matches());
    });
    dark.set_onchange(Some(changed.into_js_value().unchecked_ref()));
}

#[component]
fn App() -> impl IntoView {
    let photo = RwSignal::new_local(Photo::new("見本.png".into(), sample(1500, 1000)));
    let look = RwSignal::new(Look::default());
    let is_before = RwSignal::new(false);
    let trouble = RwSignal::new(String::new());
    let is_saving = RwSignal::new(false);
    let picker = NodeRef::<Input>::new();

    let open = move |file: File| {
        spawn_local(async move {
            match files::read(&file).await {
                Ok(whole) => {
                    trouble.set(String::new());
                    look.set(Look::default());
                    photo.set(Photo::new(file.name(), whole));
                }
                Err(error) => trouble.set(error),
            }
        });
    };
    let choose = move || {
        if let Some(input) = picker.get_untracked() {
            input.click();
        }
    };
    let save = move || {
        if is_saving.get_untracked() {
            return;
        }
        is_saving.set(true);
        spawn_local(async move {
            let Photo { name, whole, .. } = photo.get_untracked();
            let done = files::save(&name, || apply(&whole, look.get_untracked()).0).await;
            trouble.set(done.err().unwrap_or_default());
            is_saving.set(false);
        });
    };
    let turn = move || photo.update(|photo| *photo = photo.turned());
    let reset = move || look.set(Look::default());
    menu::set(choose, save, turn, reset);

    let drop = move |event: DragEvent| {
        event.prevent_default();
        let files = event.data_transfer().and_then(|given| given.files());
        if let Some(file) = files.and_then(|files| files.get(0)) {
            open(file);
        }
    };
    let chosen = move |_| {
        let Some(input) = picker.get_untracked() else {
            return;
        };
        if let Some(file) = input.files().and_then(|files| files.get(0)) {
            open(file);
        }
        // 同じ写真をもう一度選んでも、開き直せるように
        input.set_value("");
    };

    view! {
        <main on:drop=drop on:dragover=|event| event.prevent_default()>
            <header>
                <input
                    node_ref=picker
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    on:change=chosen
                />
                <button class="najimu-button-btn" on:click=move |_| choose()>
                    "開く"
                </button>
                <button
                    class="najimu-button-btn najimu-button-is-strong"
                    disabled=is_saving
                    on:click=move |_| save()
                >
                    "保存"
                </button>
                <span class="name">{move || photo.with(|photo| photo.name.clone())}</span>
                <button class="najimu-button-btn" on:click=move |_| turn()>
                    "回す"
                </button>
                <button
                    class="najimu-button-btn"
                    aria-pressed=move || is_before.get().to_string()
                    on:click=move |_| is_before.update(|is| *is = !*is)
                >
                    "元の写真"
                </button>
            </header>
            <Shown photo look is_before />
            <aside>
                <div class="ready">
                    {READY
                        .map(|(name, ready)| {
                            view! {
                                <button
                                    class="najimu-button-btn"
                                    aria-pressed=move || (look.get() == ready).to_string()
                                    on:click=move |_| look.set(ready)
                                >
                                    {name}
                                </button>
                            }
                        })
                        .collect_view()}
                </div>
                {PARTS.map(|part| view! { <Slider part look /> }).collect_view()}
                <button
                    class="najimu-button-btn"
                    disabled=move || look.get() == Look::default()
                    on:click=move |_| reset()
                >
                    "最初に戻す"
                </button>
            </aside>
            <p role="alert">{trouble}</p>
        </main>
    }
}

#[component]
fn Slider(part: Part, look: RwSignal<Look>) -> impl IntoView {
    let (name, of) = part;
    let value = Memo::new(move |_| *of(&mut look.get()));
    view! {
        <label>
            <span>{name}</span>
            <output>{move || format!("{:+.0}", value.get()).replace("+0", "0")}</output>
            <input
                type="range"
                min="-100"
                max="100"
                prop:value=move || value.get().to_string()
                on:input=move |event| {
                    if let Ok(new) = event_target_value(&event).parse() {
                        look.update(|look| *of(look) = new);
                    }
                }
            />
        </label>
    }
}

/// 写真と、明るさの分布と、かかった時間。
#[component]
fn Shown(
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
