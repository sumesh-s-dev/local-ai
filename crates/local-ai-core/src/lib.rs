//! OpenAI-compatible client for local llama-server.

use std::time::Duration;

use futures::StreamExt;
use serde::Serialize;
use tokio::sync::mpsc;

pub const API_BASE: &str = "http://127.0.0.1:8081";
pub const MODEL_ID: &str =
    "/home/knight/llm/models/Qwen3.5-9B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf";

#[derive(Clone, Debug)]
pub enum StreamEvent {
    ContentDelta(String),
    ReasoningDelta(String),
    Done { error: Option<String>, tokens: Option<u32> },
}

#[derive(Serialize)]
struct ChatBody<'a> {
    model: &'a str,
    messages: &'a [serde_json::Value],
    stream: bool,
    cache_prompt: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    stream_options: Option<serde_json::Value>,
    chat_template_kwargs: serde_json::Value,
    temperature: f32,
    top_p: f32,
    top_k: i32,
    presence_penalty: f32,
    frequency_penalty: f32,
    max_tokens: u32,
}

pub async fn server_ready() -> bool {
    let Ok(client) = reqwest::Client::builder()
        .timeout(Duration::from_secs(2))
        .build()
    else {
        return false;
    };
    client
        .get(format!("{API_BASE}/v1/models"))
        .send()
        .await
        .map(|r| r.status().is_success())
        .unwrap_or(false)
}

pub async fn stream_chat(
    messages: Vec<serde_json::Value>,
    think: bool,
    tx: mpsc::UnboundedSender<StreamEvent>,
) {
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(600))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            let _ = tx.send(StreamEvent::Done {
                error: Some(e.to_string()),
                tokens: None,
            });
            return;
        }
    };

    let body = ChatBody {
        model: MODEL_ID,
        messages: &messages,
        stream: true,
        cache_prompt: true,
        stream_options: Some(serde_json::json!({ "include_usage": true })),
        chat_template_kwargs: serde_json::json!({ "enable_thinking": think }),
        temperature: if think { 0.6 } else { 0.7 },
        top_p: if think { 0.95 } else { 0.8 },
        top_k: if think { 20 } else { 40 },
        presence_penalty: if think { 0.0 } else { 1.2 },
        frequency_penalty: if think { 0.0 } else { 0.15 },
        max_tokens: 4096,
    };

    let res = match client
        .post(format!("{API_BASE}/v1/chat/completions"))
        .json(&body)
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            let _ = tx.send(StreamEvent::Done {
                error: Some(e.to_string()),
                tokens: None,
            });
            return;
        }
    };

    let status = res.status();
    if !status.is_success() {
        let err = res.text().await.unwrap_or_default();
        let _ = tx.send(StreamEvent::Done {
            error: Some(format!("HTTP {status}: {err}")),
            tokens: None,
        });
        return;
    }

    let mut stream = res.bytes_stream();
    let mut buf = String::new();
    let mut last_tokens = None;

    while let Some(chunk) = stream.next().await {
        let chunk = match chunk {
            Ok(c) => c,
            Err(e) => {
                let _ = tx.send(StreamEvent::Done {
                    error: Some(e.to_string()),
                    tokens: last_tokens,
                });
                return;
            }
        };
        buf.push_str(&String::from_utf8_lossy(&chunk));
        while let Some(pos) = buf.find('\n') {
            let line = buf[..pos].trim().to_string();
            buf = buf[pos + 1..].to_string();
            if !line.starts_with("data:") {
                continue;
            }
            let data = line[5..].trim();
            if data == "[DONE]" {
                continue;
            }
            let Ok(parsed) = serde_json::from_str::<serde_json::Value>(data) else {
                continue;
            };
            if let Some(u) = parsed.get("usage") {
                last_tokens = u
                    .get("completion_tokens")
                    .and_then(|v| v.as_u64())
                    .map(|n| n as u32);
            }
            let delta = parsed
                .pointer("/choices/0/delta")
                .cloned()
                .unwrap_or(serde_json::Value::Null);
            if let Some(r) = delta.get("reasoning_content").and_then(|v| v.as_str()) {
                if !r.is_empty() {
                    let _ = tx.send(StreamEvent::ReasoningDelta(r.to_string()));
                }
            }
            if let Some(c) = delta.get("content").and_then(|v| v.as_str()) {
                if !c.is_empty() {
                    let _ = tx.send(StreamEvent::ContentDelta(c.to_string()));
                }
            }
        }
    }
    let _ = tx.send(StreamEvent::Done {
        error: None,
        tokens: last_tokens,
    });
}

pub fn user_message_text(text: &str) -> serde_json::Value {
    serde_json::json!({ "role": "user", "content": text })
}

pub fn user_message_vision(text: &str, data_urls: &[String]) -> serde_json::Value {
    let mut parts: Vec<serde_json::Value> = Vec::new();
    if !text.is_empty() {
        parts.push(serde_json::json!({ "type": "text", "text": text }));
    }
    for url in data_urls {
        parts.push(serde_json::json!({
            "type": "image_url",
            "image_url": { "url": url }
        }));
    }
    serde_json::json!({ "role": "user", "content": parts })
}

pub fn assistant_message(text: &str) -> serde_json::Value {
    serde_json::json!({ "role": "assistant", "content": text })
}