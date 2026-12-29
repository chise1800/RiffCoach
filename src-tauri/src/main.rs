#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod coach;

fn main() {
    tauri::Builder::default()
        .manage(coach::Backend::default())
        .invoke_handler(tauri::generate_handler![
            coach::coach_key,
            coach::coach_ask,
            coach::coach_cancel,
        ])
        .run(tauri::generate_context!())
        .expect("error while running RiffCoach");
}
