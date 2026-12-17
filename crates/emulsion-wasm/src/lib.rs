//! WebAssembly bindings for Emulsion.
//!
//! Compiled to `wasm32-unknown-unknown` and loaded in a Web Worker. Only thin
//! glue lives here; all simulation logic stays in `emulsion-core`.

use wasm_bindgen::prelude::*;

/// Version of the core library, so the web UI can check what it loaded.
#[wasm_bindgen]
pub fn version() -> String {
    emulsion_core::VERSION.to_string()
}
