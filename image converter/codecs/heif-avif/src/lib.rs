#![forbid(unsafe_code)]
use heifer::{EncodeCodec, EncodeOptions, EncodeSpeed};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn encode(rgba: &[u8], width: u32, height: u32, quality: u8, avif: bool) -> Result<Vec<u8>, JsError> {
    if width == 0 || height == 0 || width > 8192 || height > 8192 ||
        u64::from(width) * u64::from(height) > 40_000_000 ||
        rgba.len() != width as usize * height as usize * 4
    { return Err(JsError::new("Image dimensions or pixels are invalid")); }
    let options = EncodeOptions::new()
        .with_codec(if avif { EncodeCodec::Av1 } else { EncodeCodec::Hevc })
        .with_quality(quality.clamp(1, 100))
        .with_speed(EncodeSpeed::Fast)
        .with_max_threads(1);
    heifer::encode_rgba8(width, height, rgba, &options).map_err(|error| JsError::new(&error.to_string()))
}
