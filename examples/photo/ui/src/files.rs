//! 写真を読んで、保存する。
use std::io::Cursor;

use image::{DynamicImage, ImageDecoder as _, ImageFormat, ImageReader, RgbaImage};
use js_sys::{Object, Reflect, Uint8Array};
use leptos::prelude::{document, window};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::JsFuture;
use web_sys::{
    Blob, BlobPropertyBag, File, FileSystemFileHandle, FileSystemWritableFileStream,
    HtmlAnchorElement, Url,
};

#[wasm_bindgen]
extern "C" {
    /// Chrome と Edge と、okeru のウィンドウにある。web-sys にはまだ無い。
    #[wasm_bindgen(catch, js_name = showSaveFilePicker)]
    async fn show_save_file_picker(options: &Object) -> Result<JsValue, JsValue>;
}

fn said(error: &JsValue) -> String {
    error.dyn_ref::<js_sys::Error>().map_or_else(
        || format!("{error:?}"),
        |error| String::from(error.message()),
    )
}

pub async fn read(file: &File) -> Result<RgbaImage, String> {
    let bytes = JsFuture::from(file.array_buffer())
        .await
        .map_err(|error| said(&error))?;
    let bytes = Uint8Array::new(&bytes).to_vec();
    decode(bytes).map_err(|_| format!("{} は、写真として開けませんでした", file.name()))
}

fn decode(bytes: Vec<u8>) -> image::ImageResult<RgbaImage> {
    let reader = ImageReader::new(Cursor::new(bytes)).with_guessed_format()?;
    let mut decoder = reader.into_decoder()?;
    // スマホの写真は、向きが別に書いてある
    let turn = decoder.orientation()?;
    let mut photo = DynamicImage::from_decoder(decoder)?;
    photo.apply_orientation(turn);
    Ok(photo.into_rgba8())
}

/// 場所を聞いて保存する。やめたときも `Ok`。写真を作るのは、場所が決まってから。
pub async fn save(name: &str, make: impl FnOnce() -> RgbaImage) -> Result<(), String> {
    let stem = name.rsplit_once('.').map_or(name, |(stem, _)| stem);
    let is_jpeg = name.to_lowercase().ends_with(".jpg") || name.to_lowercase().ends_with(".jpeg");
    let (end, kind, format) = if is_jpeg {
        ("jpg", "image/jpeg", ImageFormat::Jpeg)
    } else {
        ("png", "image/png", ImageFormat::Png)
    };
    let name = format!("{stem}-直した.{end}");
    let encode = || -> Result<Vec<u8>, String> {
        let mut bytes = Cursor::new(vec![]);
        let photo = DynamicImage::from(make());
        // JPEG には透明が無い
        let photo = if is_jpeg {
            photo.into_rgb8().into()
        } else {
            photo
        };
        photo
            .write_to(&mut bytes, format)
            .map_err(|error| error.to_string())?;
        Ok(bytes.into_inner())
    };
    if !Reflect::has(&window(), &"showSaveFilePicker".into()).unwrap_or(false) {
        return download(&name, kind, &encode()?).map_err(|error| said(&error));
    }
    let options = Object::new();
    let _ = Reflect::set(&options, &"suggestedName".into(), &name.into());
    let handle = match show_save_file_picker(&options).await {
        Ok(handle) => FileSystemFileHandle::from(handle),
        Err(error) if is_cancel(&error) => return Ok(()),
        Err(error) => return Err(said(&error)),
    };
    write(&handle, &encode()?)
        .await
        .map_err(|error| said(&error))
}

fn is_cancel(error: &JsValue) -> bool {
    error
        .dyn_ref::<js_sys::Error>()
        .is_some_and(|error| error.name() == "AbortError")
}

async fn write(handle: &FileSystemFileHandle, bytes: &[u8]) -> Result<(), JsValue> {
    let stream = JsFuture::from(handle.create_writable()).await?;
    let stream = FileSystemWritableFileStream::from(stream);
    JsFuture::from(stream.write_with_u8_array(bytes)?).await?;
    JsFuture::from(stream.close()).await?;
    Ok(())
}

/// Safari と Firefox には保存の画面が無いので、ダウンロードにする。
fn download(name: &str, kind: &str, bytes: &[u8]) -> Result<(), JsValue> {
    let options = BlobPropertyBag::new();
    options.set_type(kind);
    let parts = js_sys::Array::of1(&Uint8Array::from(bytes));
    let blob = Blob::new_with_u8_array_sequence_and_options(&parts, &options)?;
    let url = Url::create_object_url_with_blob(&blob)?;
    let link: HtmlAnchorElement = document().create_element("a")?.unchecked_into();
    link.set_href(&url);
    link.set_download(name);
    link.click();
    Url::revoke_object_url(&url)
}
