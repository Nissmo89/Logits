#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[path = "../../src/main.rs"]
#[allow(dead_code)]
mod backend;

use std::path::PathBuf;
use std::sync::Mutex;
use tauri::path::BaseDirectory;
use tauri::webview::WebviewWindowBuilder;
use tauri::{Manager, RunEvent, WebviewUrl};

struct BackendState(Mutex<Option<backend::ServerHandle>>);

fn resource_root(app: &tauri::App) -> Result<PathBuf, Box<dyn std::error::Error>> {
    let packaged_root = app.path().resolve(".", BaseDirectory::Resource)?;
    if packaged_root.join("web").join("index.html").is_file()
        && packaged_root.join("content").join("problems").is_dir()
    {
        return Ok(packaged_root);
    }

    let development_root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..");
    development_root
        .canonicalize()
        .map_err(|error| format!("Could not locate the development project root: {error}").into())
}

fn main() {
    let app = tauri::Builder::default()
        .setup(|app| {
            let root = resource_root(app)?;
            let server = backend::start_server(8765, false, Some(root))?;
            let url = server.url().parse()?;

            app.manage(BackendState(Mutex::new(Some(server))));
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                .title("Logits")
                .inner_size(1050.0, 700.0)
                .min_inner_size(900.0, 600.0)
                .maximized(false)
                .resizable(true)
                .build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Logits desktop application");

    app.run(|app_handle, event| {
        if matches!(event, RunEvent::Exit) {
            if let Some(state) = app_handle.try_state::<BackendState>() {
                if let Ok(mut server) = state.0.lock() {
                    if let Some(server) = server.take() {
                        server.stop();
                    }
                }
            }
        }
    });
}

