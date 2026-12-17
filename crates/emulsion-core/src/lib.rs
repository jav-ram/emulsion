//! Emulsion core: the film simulation itself.
//!
//! This crate holds everything that defines and runs a simulation: the film stock
//! model, the pipeline stages and the grain models. It does no file, network or
//! browser I/O, so the same code runs natively (`emulsion-cli`) and in WebAssembly
//! (`emulsion-wasm`). See `docs/design.md` for the design.

/// Version of the core library.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_is_semver() {
        let parts: Vec<&str> = VERSION.split('.').collect();
        assert_eq!(parts.len(), 3, "unexpected version {VERSION}");
        assert!(parts.iter().all(|p| p.parse::<u32>().is_ok()));
    }
}
