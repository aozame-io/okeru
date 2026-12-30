//! ウィンドウのメニュー。okeru の `setMenu()` を Rust から呼ぶ。ブラウザで開いたときは、何も起きない。
use js_sys::{Array, Object, Promise, Reflect};
use wasm_bindgen::prelude::*;

#[wasm_bindgen(module = "@okeru/webview/page")]
extern "C" {
    #[wasm_bindgen(js_name = setMenu)]
    fn set_menu(menus: &Array) -> Promise;
}

fn object<const N: usize>(entries: [(&str, JsValue); N]) -> JsValue {
    let made = Object::new();
    for (name, value) in entries {
        // 作ったばかりのオブジェクトなので、断られない
        let _ = Reflect::set(&made, &name.into(), &value);
    }
    made.into()
}

fn line(label: &str, key: &str, act: impl Fn() + 'static) -> JsValue {
    let act = Closure::<dyn Fn()>::new(act).into_js_value();
    object([
        ("label", label.into()),
        ("key", key.into()),
        ("onClick", act),
    ])
}

fn role(label: &str, role: &str) -> JsValue {
    object([("label", label.into()), ("role", role.into())])
}

pub fn set(
    open: impl Fn() + 'static,
    save: impl Fn() + 'static,
    turn: impl Fn() + 'static,
    reset: impl Fn() + 'static,
) {
    let file = Array::of4(
        &line("開く…", "CmdOrCtrl+O", open),
        &line("保存…", "CmdOrCtrl+S", save),
        &object([("role", "separator".into())]),
        &role("終了", "quit"),
    );
    let photo = Array::of2(
        &line("右に回す", "CmdOrCtrl+R", turn),
        &line("最初に戻す", "CmdOrCtrl+0", reset),
    );
    let menus = Array::of2(
        &object([("label", "ファイル".into()), ("items", file.into())]),
        &object([("label", "写真".into()), ("items", photo.into())]),
    );
    // メニューが出せなくても、画面のボタンで同じことができる
    let _ = set_menu(&menus);
}
