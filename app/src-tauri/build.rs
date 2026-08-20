fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        cc::Build::new()
            .file("macos/AmadeusMenuBar.m")
            .flag("-fobjc-arc")
            .compile("amadeus_menu_bar");
        println!("cargo:rustc-link-lib=framework=AppKit");
        println!("cargo:rustc-link-lib=framework=QuartzCore");
        println!("cargo:rerun-if-changed=macos/AmadeusMenuBar.m");
    }
    tauri_build::build()
}
