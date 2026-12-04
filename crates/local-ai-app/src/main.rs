//! Native Local AI chat — pure Rust UI (egui), no HTML webview.

use std::path::PathBuf;
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::thread;

use base64::{engine::general_purpose::STANDARD, Engine};
use eframe::egui;
use image::codecs::jpeg::JpegEncoder;
use image::ImageReader;
use local_ai_core::{
    assistant_message, server_ready, stream_chat, user_message_text, user_message_vision,
    StreamEvent,
};
use local_ai_perms::{PermissionsConfig, MODULE_DEFS};
use local_ai_stt::transcribe_pcm16k;
use tokio::runtime::Runtime;

#[derive(Clone)]
struct ImageAttach {
    name: String,
    data_url: String,
}

#[derive(Clone)]
enum Role {
    User,
    Assistant,
}

#[derive(Clone)]
struct Turn {
    role: Role,
    text: String,
    reasoning: String,
}

enum UiMsg {
    ServerReady(bool),
    Stream(StreamEvent),
    SttDone(Result<String, String>),
    SttWarm(Result<(), String>),
}

struct LocalAiApp {
    rt: Runtime,
    ui_tx: Sender<UiMsg>,
    ui_rx: Receiver<UiMsg>,
    turns: Vec<Turn>,
    api_history: Vec<serde_json::Value>,
    input: String,
    images: Vec<ImageAttach>,
    streaming: bool,
    stream_buf: String,
    stream_reason: String,
    think: bool,
    server_ok: bool,
    status: String,
    stt_ready: bool,
    recording: bool,
    mic_stop: Option<Sender<()>>,
    mic_result: Option<Receiver<(Vec<f32>, u32)>>,
    scroll_to_end: bool,
    perms: PermissionsConfig,
    show_permissions: bool,
    workspace_label: String,
    workspace_primary: String,
    workspace_extra: Vec<String>,
    active_file_hint: Option<String>,
    ide_host: String,
    sent_workspace_ctx: bool,
}

#[derive(Default)]
struct WorkspaceCtx {
    primary: String,
    extra: Vec<String>,
    label: String,
    active_relative: Option<String>,
    host: String,
}

fn workspace_from_ide_json() -> WorkspaceCtx {
    let path = std::path::PathBuf::from(
        std::env::var("HOME").unwrap_or_else(|_| "/tmp".into()),
    )
    .join("llm/ide-context.json");
    let Ok(raw) = std::fs::read_to_string(&path) else {
        return WorkspaceCtx::default();
    };
    let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return WorkspaceCtx::default();
    };
    let primary = v
        .get("primaryRoot")
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string();
    let extra: Vec<String> = v
        .get("roots")
        .and_then(|r| r.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|e| e.get("path").and_then(|p| p.as_str()))
                .filter(|p| *p != primary.as_str())
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();
    let label = if primary.is_empty() {
        "No IDE folder".into()
    } else {
        std::path::Path::new(&primary)
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("workspace")
            .to_string()
    };
    let active_relative = v
        .get("activeRelative")
        .and_then(|x| x.as_str())
        .map(str::to_string);
    let host = v
        .get("host")
        .and_then(|x| x.as_str())
        .unwrap_or("IDE")
        .to_string();
    WorkspaceCtx {
        primary,
        extra,
        label,
        active_relative,
        host,
    }
}

fn resolve_workspace(cli_primary: Option<String>, cli_extra: Vec<String>) -> WorkspaceCtx {
    let mut ctx = workspace_from_ide_json();
    if let Some(p) = cli_primary.filter(|s| !s.is_empty()) {
        ctx.primary = p.clone();
        ctx.label = std::path::Path::new(&p)
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("workspace")
            .to_string();
    } else if let Ok(p) = std::env::var("LOCAL_AI_WORKSPACE") {
        if !p.is_empty() {
            ctx.primary = p.clone();
            ctx.label = std::path::Path::new(&p)
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("workspace")
                .to_string();
        }
    }
    if !cli_extra.is_empty() {
        ctx.extra = cli_extra;
    }
    ctx
}

fn resample_16k(audio: &[f32], from_rate: u32) -> Vec<f32> {
    if from_rate == 16_000 || from_rate == 0 {
        return audio.to_vec();
    }
    let out_len = (audio.len() as u64 * 16_000 / from_rate as u64) as usize;
    if out_len == 0 {
        return Vec::new();
    }
    let mut out = Vec::with_capacity(out_len);
    for i in 0..out_len {
        let src = (i as f64 * from_rate as f64 / 16_000.0).floor() as usize;
        out.push(audio[src.min(audio.len() - 1)]);
    }
    out
}

fn compress_image_path(path: &PathBuf) -> Option<ImageAttach> {
    let name = path.file_name()?.to_string_lossy().to_string();
    let img = ImageReader::open(path).ok()?.decode().ok()?;
    let rgb = img.to_rgb8();
    let (w, h) = (rgb.width(), rgb.height());
    let max = 1280u32;
    let thumb = if w > max || h > max {
        let scale = max as f32 / w.max(h) as f32;
        let nw = (w as f32 * scale).round() as u32;
        let nh = (h as f32 * scale).round() as u32;
        image::imageops::resize(&rgb, nw, nh, image::imageops::FilterType::Triangle)
    } else {
        rgb
    };
    let mut buf = Vec::new();
    let mut enc = JpegEncoder::new_with_quality(&mut buf, 82);
    enc.encode_image(&thumb).ok()?;
    let b64 = STANDARD.encode(buf);
    Some(ImageAttach {
        name,
        data_url: format!("data:image/jpeg;base64,{b64}"),
    })
}

fn start_mic() -> (Sender<()>, Receiver<(Vec<f32>, u32)>) {
    let (stop_tx, stop_rx) = mpsc::channel::<()>();
    let (out_tx, out_rx) = mpsc::channel();
    thread::spawn(move || {
        use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
        let host = cpal::default_host();
        let Some(device) = host.default_input_device() else {
            let _ = out_tx.send((Vec::new(), 48_000));
            return;
        };
        let Ok(config) = device.default_input_config() else {
            let _ = out_tx.send((Vec::new(), 48_000));
            return;
        };
        let sample_rate = config.sample_rate().0;
        let samples: Arc<Mutex<Vec<f32>>> = Arc::new(Mutex::new(Vec::new()));
        let samples_c = Arc::clone(&samples);
        let stream = match device.build_input_stream(
            &config.clone().into(),
            move |data: &[f32], _: &cpal::InputCallbackInfo| {
                if let Ok(mut v) = samples_c.lock() {
                    v.extend_from_slice(data);
                }
            },
            |_| {},
            None,
        ) {
            Ok(s) => s,
            Err(_) => {
                let _ = out_tx.send((Vec::new(), sample_rate));
                return;
            }
        };
        if stream.play().is_err() {
            let _ = out_tx.send((Vec::new(), sample_rate));
            return;
        }
        let _ = stop_rx.recv();
        drop(stream);
        let pcm = samples.lock().map(|v| v.clone()).unwrap_or_default();
        let _ = out_tx.send((pcm, sample_rate));
    });
    (stop_tx, out_rx)
}

impl LocalAiApp {
    fn workspace_blurb(&self) -> String {
        if self.workspace_primary.is_empty() {
            return String::new();
        }
        let mut s = format!(
            "[IDE context · {}]\nPrimary project root: {}\nAll work paths are relative to this root unless absolute.",
            self.ide_host,
            self.workspace_primary
        );
        if !self.workspace_extra.is_empty() {
            s.push_str("\nAdditional roots: ");
            s.push_str(&self.workspace_extra.join(", "));
        }
        if let Some(f) = &self.active_file_hint {
            s.push_str("\nActive file when launched: ");
            s.push_str(f);
        }
        s
    }

    fn new(
        cc: &eframe::CreationContext<'_>,
        boot: &BootArgs,
    ) -> Self {
        cc.egui_ctx.set_visuals(egui::Visuals::dark());
        cc.egui_ctx.set_pixels_per_point(1.15);

        let (ui_tx, ui_rx) = mpsc::channel();
        let rt = Runtime::new().expect("tokio");
        let t1 = ui_tx.clone();
        rt.spawn(async move {
            let _ = t1.send(UiMsg::ServerReady(server_ready().await));
        });
        let t2 = ui_tx.clone();
        thread::spawn(move || {
            let _ = t2.send(UiMsg::SttWarm(local_ai_stt::warm_model()));
        });

        Self {
            rt,
            ui_tx,
            ui_rx,
            turns: Vec::new(),
            api_history: Vec::new(),
            input: boot.prompt.clone().unwrap_or_default(),
            images: Vec::new(),
            streaming: false,
            stream_buf: String::new(),
            stream_reason: String::new(),
            think: false,
            server_ok: false,
            status: "Starting…".into(),
            stt_ready: false,
            recording: false,
            mic_stop: None,
            mic_result: None,
            scroll_to_end: true,
            perms: PermissionsConfig::load(),
            show_permissions: boot.open_permissions,
            workspace_label: boot.workspace.label.clone(),
            workspace_primary: boot.workspace.primary.clone(),
            workspace_extra: boot.workspace.extra.clone(),
            active_file_hint: boot.workspace.active_relative.clone(),
            ide_host: boot.workspace.host.clone(),
            sent_workspace_ctx: false,
        }
    }

    fn persist_perms(&mut self) {
        if let Err(e) = self.perms.save() {
            self.status = format!("Could not save permissions: {e}");
        } else {
            self.status = "Permissions saved".into();
        }
    }

    fn perm_denied(&mut self, module: &str, label: &str) {
        self.status = format!("Blocked: enable “{label}” in Permissions (module: {module})");
    }

    fn draw_permissions(&mut self, ctx: &egui::Context) {
        egui::SidePanel::right("permissions")
            .resizable(true)
            .default_width(280.0)
            .show_animated(ctx, self.show_permissions, |ui| {
                ui.heading("Module permissions");
                ui.label("Disabled modules are enforced in this app and in Cursor.");
                ui.add_space(6.0);
                let mut changed = false;
                for d in MODULE_DEFS {
                    let mut on = self.perms.enabled(d.id);
                    ui.group(|ui| {
                        if ui.checkbox(&mut on, d.label).changed() {
                            changed = true;
                            self.perms.set_enabled(d.id, on);
                        }
                        ui.label(
                            egui::RichText::new(d.detail)
                                .small()
                                .color(egui::Color32::from_gray(160)),
                        );
                        let state = if on { "ON" } else { "OFF" };
                        ui.label(
                            egui::RichText::new(state)
                                .small()
                                .color(if on {
                                    egui::Color32::from_rgb(120, 200, 140)
                                } else {
                                    egui::Color32::from_rgb(220, 120, 120)
                                }),
                        );
                    });
                }
                if changed {
                    self.persist_perms();
                }
                ui.add_space(8.0);
                if ui.button("Close").clicked() {
                    self.show_permissions = false;
                }
                ui.label(
                    egui::RichText::new(format!(
                        "File: {}",
                        local_ai_perms::default_config_path().display()
                    ))
                    .small()
                    .monospace(),
                );
            });
    }

    fn poll_mic_result(&mut self) {
        let mut done = None;
        if let Some(rx) = &self.mic_result {
            if let Ok((pcm, rate)) = rx.try_recv() {
                done = Some((pcm, rate));
            }
        }
        if let Some((pcm, rate)) = done {
            self.mic_result = None;
            let ui_tx = self.ui_tx.clone();
            thread::spawn(move || {
                let pcm16 = resample_16k(&pcm, rate);
                let text = transcribe_pcm16k(&pcm16).unwrap_or_default();
                let _ = ui_tx.send(UiMsg::SttDone(Ok(text)));
            });
        }
    }

    fn poll_backend(&mut self) {
        self.poll_mic_result();
        while let Ok(msg) = self.ui_rx.try_recv() {
            match msg {
                UiMsg::ServerReady(ok) => {
                    self.server_ok = ok;
                    self.status = if ok {
                        "Qwen 9B · Rust UI · llama-server :8081".into()
                    } else {
                        "Offline — `qwen-toggle on`".into()
                    };
                }
                UiMsg::SttWarm(Ok(())) => self.stt_ready = true,
                UiMsg::SttWarm(Err(e)) => self.status = format!("Voice: {e}"),
                UiMsg::SttDone(Ok(text)) => {
                    if text.is_empty() {
                        self.status = "No speech — try again".into();
                    } else {
                        if !self.input.is_empty() {
                            self.input.push(' ');
                        }
                        self.input.push_str(&text);
                    }
                }
                UiMsg::SttDone(Err(e)) => self.status = format!("STT: {e}"),
                UiMsg::Stream(ev) => match ev {
                    StreamEvent::ContentDelta(s) => {
                        self.stream_buf.push_str(&s);
                        self.scroll_to_end = true;
                    }
                    StreamEvent::ReasoningDelta(s) => {
                        self.stream_reason.push_str(&s);
                        self.scroll_to_end = true;
                    }
                    StreamEvent::Done { error, tokens } => {
                        self.streaming = false;
                        self.status = error.unwrap_or_else(|| {
                            tokens
                                .map(|t| format!("Done · ~{t} tok"))
                                .unwrap_or_else(|| "Done".into())
                        });
                        let text = std::mem::take(&mut self.stream_buf);
                        let reasoning = std::mem::take(&mut self.stream_reason);
                        if !text.is_empty() || !reasoning.is_empty() {
                            self.turns.push(Turn {
                                role: Role::Assistant,
                                text: text.clone(),
                                reasoning,
                            });
                            self.api_history.push(assistant_message(&text));
                        }
                    }
                },
            }
        }
    }

    fn send(&mut self) {
        if self.streaming || !self.server_ok {
            return;
        }
        let mut raw = self.input.trim().to_string();
        if raw.is_empty() && self.images.is_empty() {
            return;
        }
        if !self.sent_workspace_ctx {
            let blurb = self.workspace_blurb();
            if !blurb.is_empty() {
                raw = format!("{blurb}\n\n{raw}");
                self.sent_workspace_ctx = true;
            }
        }
        if !self.images.is_empty() && !self.perms.enabled("vision_images") {
            self.perm_denied("vision_images", "Vision / images");
            return;
        }
        let urls: Vec<String> = self.images.iter().map(|i| i.data_url.clone()).collect();
        let user_msg = if urls.is_empty() {
            user_message_text(&raw)
        } else {
            let prompt = if raw.is_empty() {
                "Analyze the attached image(s)."
            } else {
                raw.as_str()
            };
            user_message_vision(prompt, &urls)
        };
        let display = if raw.is_empty() && !urls.is_empty() {
            format!("[{} image(s)]", urls.len())
        } else {
            raw.clone()
        };
        self.turns.push(Turn {
            role: Role::User,
            text: display,
            reasoning: String::new(),
        });
        self.api_history.push(user_msg);
        self.input.clear();
        self.images.clear();
        self.stream_buf.clear();
        self.stream_reason.clear();
        self.streaming = true;
        self.scroll_to_end = true;

        let messages = self.api_history.clone();
        let think = self.think;
        let (ev_tx, mut ev_rx) = tokio::sync::mpsc::unbounded_channel();
        let ui_tx = self.ui_tx.clone();
        self.rt.spawn(async move {
            stream_chat(messages, think, ev_tx).await;
        });
        let ui_tx2 = ui_tx.clone();
        self.rt.spawn(async move {
            while let Some(ev) = ev_rx.recv().await {
                let _ = ui_tx2.send(UiMsg::Stream(ev));
            }
        });
    }

    fn toggle_mic(&mut self) {
        if self.recording {
            if let Some(stop) = self.mic_stop.take() {
                let _ = stop.send(());
            }
            self.recording = false;
            self.status = "Transcribing…".into();
            return;
        }
        if !self.perms.enabled("voice_input") {
            self.perm_denied("voice_input", "Voice input");
            return;
        }
        if !self.stt_ready {
            self.status = "Voice model loading…".into();
            return;
        }
        let (stop_tx, out_rx) = start_mic();
        self.mic_stop = Some(stop_tx);
        self.mic_result = Some(out_rx);
        self.recording = true;
        self.status = "Recording — click ■ Stop".into();
    }
}

impl eframe::App for LocalAiApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        self.poll_backend();
        if self.streaming || self.recording {
            ctx.request_repaint_after(std::time::Duration::from_millis(12));
        }
        self.draw_permissions(ctx);

        egui::TopBottomPanel::top("top").show(ctx, |ui| {
            ui.horizontal(|ui| {
                ui.strong("Local AI 2026");
                ui.separator();
                ui.label(format!(
                    "Workspace: {}",
                    if self.workspace_label.is_empty() {
                        "—".into()
                    } else {
                        self.workspace_label.clone()
                    }
                ));
                ui.separator();
                ui.label(&self.status);
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    let perm_on = if self.show_permissions { "Permissions ▾" } else { "Permissions" };
                    if ui.button(perm_on).clicked() {
                        self.show_permissions = !self.show_permissions;
                        self.perms = PermissionsConfig::load();
                    }
                    ui.checkbox(&mut self.think, "Think");
                    let attach = ui.add_enabled(self.perms.enabled("vision_images"), egui::Button::new("Attach"));
                    if attach.clicked() {
                        if !self.perms.enabled("vision_images") {
                            self.perm_denied("vision_images", "Vision / images");
                        } else if let Some(path) = rfd::FileDialog::new()
                            .add_filter("Images", &["png", "jpg", "jpeg", "webp"])
                            .pick_file()
                        {
                            if let Some(att) = compress_image_path(&path) {
                                self.images.push(att);
                            }
                        }
                    }
                    let mic = ui.add_enabled(
                        self.perms.enabled("voice_input") || self.recording,
                        egui::Button::new(if self.recording { "■ Stop" } else { "Mic" }),
                    );
                    if mic.clicked() {
                        self.toggle_mic();
                    }
                });
            });
        });

        egui::CentralPanel::default().show(ctx, |ui| {
            if !self.server_ok {
                ui.vertical_centered(|ui| {
                    ui.add_space(40.0);
                    ui.heading("Model is off");
                    ui.label("Start llama-server, then chat stays on your machine only.");
                    if ui.button("Start Qwen server").clicked() {
                        self.status = "Starting server…".into();
                        std::thread::spawn(|| {
                            let _ = std::process::Command::new("/home/knight/llm/qwen-toggle")
                                .arg("on")
                                .status();
                        });
                    }
                    ui.add_space(8.0);
                    ui.label(
                        egui::RichText::new("Or run: ~/llm/bin/local-ai start")
                            .small()
                            .monospace(),
                    );
                });
            }
            egui::ScrollArea::vertical()
                .stick_to_bottom(self.scroll_to_end)
                .show(ui, |ui| {
                    self.scroll_to_end = false;
                    for t in &self.turns {
                        let color = match t.role {
                            Role::User => egui::Color32::from_rgb(120, 170, 255),
                            Role::Assistant => egui::Color32::from_rgb(140, 220, 160),
                        };
                        ui.label(
                            egui::RichText::new(match t.role {
                                Role::User => "You",
                                Role::Assistant => "Assistant",
                            })
                            .color(color)
                            .strong(),
                        );
                        if !t.reasoning.is_empty() {
                            ui.label(
                                egui::RichText::new(&t.reasoning)
                                    .italics()
                                    .color(egui::Color32::from_gray(140)),
                            );
                        }
                        ui.label(&t.text);
                        ui.add_space(10.0);
                    }
                    if self.streaming {
                        if !self.stream_reason.is_empty() {
                            ui.label(
                                egui::RichText::new(&self.stream_reason)
                                    .italics()
                                    .color(egui::Color32::from_gray(140)),
                            );
                        }
                        ui.label(&self.stream_buf);
                    }
                });
        });

        egui::TopBottomPanel::bottom("composer").show(ctx, |ui| {
            if !self.images.is_empty() {
                let mut rm = None;
                ui.horizontal_wrapped(|ui| {
                    for (i, img) in self.images.iter().enumerate() {
                        ui.horizontal(|ui| {
                            ui.label(&img.name);
                            if ui.small_button("×").clicked() {
                                rm = Some(i);
                            }
                        });
                    }
                });
                if let Some(i) = rm {
                    self.images.remove(i);
                }
            }
            ui.add(
                egui::TextEdit::multiline(&mut self.input)
                    .desired_rows(3)
                    .hint_text("Ask… (Ctrl+Enter send)")
                    .desired_width(f32::INFINITY),
            );
            ui.horizontal(|ui| {
                if ui
                    .add_enabled(!self.streaming && self.server_ok, egui::Button::new("Send"))
                    .clicked()
                {
                    self.send();
                }
                if ui.button("Clear").clicked() {
                    self.turns.clear();
                    self.api_history.clear();
                    self.sent_workspace_ctx = false;
                }
            });
        });

        if ctx.input(|i| i.modifiers.ctrl && i.key_pressed(egui::Key::Enter)) {
            self.send();
        }
    }
}

struct BootArgs {
    prompt: Option<String>,
    open_permissions: bool,
    workspace: WorkspaceCtx,
}

fn parse_boot_args() -> BootArgs {
    let mut args: Vec<String> = std::env::args().skip(1).collect();
    let mut prompt = None;
    let mut open_permissions = false;
    let mut workspace_primary = None;
    let mut workspace_extra = Vec::new();
    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--prompt" => {
                i += 1;
                if i < args.len() {
                    prompt = Some(args[i].clone());
                }
            }
            "--workspace" => {
                i += 1;
                if i < args.len() {
                    workspace_primary = Some(args[i].clone());
                }
            }
            "--workspaces" => {
                i += 1;
                if i < args.len() {
                    workspace_extra = args[i]
                        .split('\n')
                        .filter(|s| !s.is_empty())
                        .map(str::to_string)
                        .collect();
                }
            }
            "--settings" | "--permissions" => open_permissions = true,
            _ => {}
        }
        i += 1;
    }
    let workspace = resolve_workspace(workspace_primary, workspace_extra);
    BootArgs {
        prompt,
        open_permissions,
        workspace,
    }
}

fn main() -> eframe::Result<()> {
    let boot = parse_boot_args();
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_inner_size([520.0, 760.0])
            .with_title("Local AI · 2026 Edition · Qwen 9B"),
        ..Default::default()
    };
    eframe::run_native(
        "local-ai-app",
        options,
        Box::new(|cc| {
            Ok(Box::new(LocalAiApp::new(cc, &boot)))
        }),
    )
}