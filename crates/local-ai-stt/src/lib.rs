//! In-process Whisper STT (whisper.cpp / whisper-rs).

use std::env;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

static CTX: OnceLock<WhisperContext> = OnceLock::new();

pub fn model_path() -> PathBuf {
    if let Ok(p) = env::var("LOCAL_AI_STT_MODEL_PATH") {
        return PathBuf::from(p);
    }
    if let Ok(name) = env::var("LOCAL_AI_STT_MODEL") {
        let home = env::var("HOME").unwrap_or_else(|_| "/tmp".into());
        return PathBuf::from(home).join("llm/models/whisper").join(format!("ggml-{name}.bin"));
    }
    PathBuf::from(env::var("HOME").unwrap_or_else(|_| "/tmp".into()))
        .join("llm/models/whisper/ggml-small.en.bin")
}

pub fn resolve_model_file() -> Result<PathBuf, String> {
    let p = model_path();
    if p.is_file() {
        return Ok(p);
    }
    let name = p
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("ggml-small.en.bin");
    let dir = PathBuf::from(env::var("HOME").unwrap_or_else(|_| "/tmp".into())).join("llm/models/whisper");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let dest = dir.join(name);
    if !dest.is_file() {
        let url = if name.contains("small.en") {
            "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.en.bin"
        } else if name.contains("base.en") {
            "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin"
        } else {
            return Err(format!(
                "model missing at {} — set LOCAL_AI_STT_MODEL_PATH",
                p.display()
            ));
        };
        let status = std::process::Command::new("curl")
            .args(["-fsSL", "-o", dest.to_string_lossy().as_ref(), url])
            .status()
            .map_err(|e| format!("curl: {e}"))?;
        if !status.success() {
            let _ = std::fs::remove_file(&dest);
            return Err("model download failed".into());
        }
    }
    Ok(dest)
}

pub fn warm_model() -> Result<(), String> {
    let file = resolve_model_file()?;
    if CTX.get().is_some() {
        return Ok(());
    }
    let ctx = WhisperContext::new_with_params(
        file.to_string_lossy().as_ref(),
        WhisperContextParameters::default(),
    )
    .map_err(|e| format!("whisper init: {e}"))?;
    let _ = CTX.set(ctx);
    Ok(())
}

fn ctx() -> Result<&'static WhisperContext, String> {
    warm_model()?;
    CTX.get().ok_or_else(|| "whisper ctx missing".into())
}

pub fn read_wav_mono_f32(path: &Path) -> Result<Vec<f32>, String> {
    let mut reader = hound::WavReader::open(path).map_err(|e| format!("wav open: {e}"))?;
    let spec = reader.spec();
    let rate = spec.sample_rate;
    let ch = spec.channels as usize;
    let samples: Vec<i16> = reader.samples().filter_map(Result::ok).collect();
    if samples.is_empty() {
        return Ok(Vec::new());
    }
    let mut audio: Vec<f32> = samples.iter().map(|&s| s as f32 / 32768.0).collect();
    if ch > 1 {
        let frames = audio.len() / ch;
        let mut mono = Vec::with_capacity(frames);
        for i in 0..frames {
            let mut sum = 0.0f32;
            for c in 0..ch {
                sum += audio[i * ch + c];
            }
            mono.push(sum / ch as f32);
        }
        audio = mono;
    }
    if rate != 16_000 && rate > 0 {
        let out_len = (audio.len() as u64 * 16_000 / rate as u64) as usize;
        if out_len == 0 {
            return Ok(Vec::new());
        }
        let mut resampled = Vec::with_capacity(out_len);
        for i in 0..out_len {
            let src = (i as f64 * rate as f64 / 16_000.0).floor() as usize;
            resampled.push(audio[src.min(audio.len() - 1)]);
        }
        audio = resampled;
    }
    Ok(audio)
}

pub fn transcribe_pcm16k(audio: &[f32]) -> Result<String, String> {
    if audio.len() < 3200 {
        return Ok(String::new());
    }
    let whisper = ctx()?;
    let mut state = whisper
        .create_state()
        .map_err(|e| format!("whisper state: {e}"))?;
    let mut params = FullParams::new(SamplingStrategy::BeamSearch {
        beam_size: 5,
        patience: 1.0,
    });
    params.set_language(Some("en"));
    params.set_translate(false);
    params.set_no_context(true);
    params.set_temperature(0.0);
    params.set_initial_prompt(
        "Conversation with a coding assistant about software, files, bugs, and tasks.",
    );
    params.set_print_special(false);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_timestamps(false);
    state
        .full(params, audio)
        .map_err(|e| format!("whisper full: {e}"))?;
    let n = state.full_n_segments();
    let mut parts = Vec::new();
    for i in 0..n {
        if let Some(seg) = state.get_segment(i) {
            if let Ok(s) = seg.to_str() {
                let t = s.trim();
                if !t.is_empty() {
                    parts.push(t.to_string());
                }
            }
        }
    }
    Ok(parts.join(" "))
}

pub fn transcribe_file(path: &Path) -> Result<String, String> {
    if !path.is_file() {
        return Ok(String::new());
    }
    let audio = read_wav_mono_f32(path)?;
    transcribe_pcm16k(&audio)
}