fn main() {
    // Reuse the desktop crate's configuration when the root `cargo run`
    // command builds the default Tauri binary.
    tauri_build::try_build(
        tauri_build::Attributes::new().config_path("tauri.conf.json"),
    )
    .expect("failed to run tauri-build");
}
