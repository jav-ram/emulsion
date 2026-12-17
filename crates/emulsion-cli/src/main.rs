//! `emulsion` command-line tool.
//!
//! Commands (`validate`, `schema`, `render`, ...) are added in later milestones.

use std::process::ExitCode;

fn main() -> ExitCode {
    match std::env::args().nth(1).as_deref() {
        Some("--version" | "-V") => {
            println!("emulsion {}", emulsion_core::VERSION);
            ExitCode::SUCCESS
        }
        Some("--help" | "-h") | None => {
            println!(
                "emulsion {}\n\nUsage: emulsion [--version | --help]",
                emulsion_core::VERSION
            );
            ExitCode::SUCCESS
        }
        Some(other) => {
            eprintln!("emulsion: unknown argument '{other}' (try --help)");
            ExitCode::FAILURE
        }
    }
}
