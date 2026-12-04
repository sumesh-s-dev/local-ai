//! User-visible module permissions — single JSON file shared with the IDE launcher.

use std::fs;
use std::io::Write;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

/// Product permissions schema (Local AI **2026 Edition**).
pub const CONFIG_VERSION: u32 = 2026;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ModulePerm {
    pub enabled: bool,
    pub label: String,
    pub detail: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PermissionsConfig {
    pub version: u32,
    pub modules: std::collections::BTreeMap<String, ModulePerm>,
}

#[derive(Clone, Copy)]
pub struct ModuleDef {
    pub id: &'static str,
    pub label: &'static str,
    pub detail: &'static str,
    pub default_enabled: bool,
}

pub const MODULE_DEFS: &[ModuleDef] = &[
    ModuleDef {
        id: "read_search",
        label: "Read & search",
        detail: "List, read, and search project files (agent tools)",
        default_enabled: true,
    },
    ModuleDef {
        id: "write_edit",
        label: "Edit & write",
        detail: "Create or modify files on disk",
        default_enabled: false,
    },
    ModuleDef {
        id: "run_shell",
        label: "Run commands",
        detail: "Execute shell commands in the workspace",
        default_enabled: false,
    },
    ModuleDef {
        id: "network_fetch",
        label: "Network fetch",
        detail: "HTTP requests to external URLs",
        default_enabled: false,
    },
    ModuleDef {
        id: "voice_input",
        label: "Voice input",
        detail: "Microphone capture and local speech-to-text",
        default_enabled: true,
    },
    ModuleDef {
        id: "vision_images",
        label: "Vision / images",
        detail: "Attach images sent to the multimodal model",
        default_enabled: true,
    },
    ModuleDef {
        id: "ide_bridge",
        label: "IDE bridge",
        detail: "Explain/Fix selection and prompts from Cursor",
        default_enabled: true,
    },
    ModuleDef {
        id: "auto_approve",
        label: "Auto-approve risky actions",
        detail: "Skip confirmation for writes and shell (when those modules are on)",
        default_enabled: false,
    },
];

pub fn default_config_path() -> PathBuf {
    std::env::var("LOCAL_AI_PERMS")
        .map(PathBuf::from)
        .unwrap_or_else(|_| {
            PathBuf::from(
                std::env::var("HOME").unwrap_or_else(|_| "/tmp".into()),
            )
            .join("llm/local-ai-permissions.json")
        })
}

impl Default for PermissionsConfig {
    fn default() -> Self {
        let mut modules = std::collections::BTreeMap::new();
        for d in MODULE_DEFS {
            modules.insert(
                d.id.to_string(),
                ModulePerm {
                    enabled: d.default_enabled,
                    label: d.label.to_string(),
                    detail: d.detail.to_string(),
                },
            );
        }
        Self {
            version: CONFIG_VERSION,
            modules,
        }
    }
}

impl PermissionsConfig {
    pub fn load() -> Self {
        let path = default_config_path();
        if !path.is_file() {
            let cfg = Self::default();
            let _ = cfg.save();
            return cfg;
        }
        match fs::read_to_string(&path) {
            Ok(raw) => match serde_json::from_str::<PermissionsConfig>(&raw) {
                Ok(mut cfg) => {
                    cfg.merge_missing_modules();
                    cfg
                }
                Err(_) => Self::default(),
            },
            Err(_) => Self::default(),
        }
    }

    fn merge_missing_modules(&mut self) {
        for d in MODULE_DEFS {
            modules_insert_default(self, *d);
        }
        self.version = CONFIG_VERSION;
    }

    pub fn save(&self) -> Result<(), String> {
        let path = default_config_path();
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let pretty = serde_json::to_string_pretty(self).map_err(|e| e.to_string())?;
        let tmp = path.with_extension("json.tmp");
        let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        f.write_all(pretty.as_bytes())
            .and_then(|_| f.write_all(b"\n"))
            .map_err(|e| e.to_string())?;
        fs::rename(tmp, path).map_err(|e| e.to_string())
    }

    pub fn enabled(&self, module_id: &str) -> bool {
        self.modules
            .get(module_id)
            .map(|m| m.enabled)
            .unwrap_or_else(|| {
                MODULE_DEFS
                    .iter()
                    .find(|d| d.id == module_id)
                    .map(|d| d.default_enabled)
                    .unwrap_or(false)
            })
    }

    pub fn set_enabled(&mut self, module_id: &str, on: bool) -> bool {
        if let Some(m) = self.modules.get_mut(module_id) {
            m.enabled = on;
            return true;
        }
        if let Some(d) = MODULE_DEFS.iter().find(|d| d.id == module_id) {
            self.modules.insert(
                module_id.to_string(),
                ModulePerm {
                    enabled: on,
                    label: d.label.to_string(),
                    detail: d.detail.to_string(),
                },
            );
            return true;
        }
        false
    }

    /// Agent tool names from the legacy stack → permission module.
    pub fn tool_allowed(&self, tool_name: &str) -> bool {
        match tool_name {
            "list_files" | "read_file" | "search_code" | "open_file" | "get_diagnostics" => {
                self.enabled("read_search")
            }
            "write_file" | "edit_file" => self.enabled("write_edit"),
            "run_command" => self.enabled("run_shell"),
            "fetch_url" => self.enabled("network_fetch"),
            _ => self.enabled("read_search"),
        }
    }

    pub fn needs_approval(&self, tool_name: &str) -> bool {
        if self.enabled("auto_approve") {
            return false;
        }
        matches!(tool_name, "write_file" | "edit_file" | "run_command")
    }
}

fn modules_insert_default(cfg: &mut PermissionsConfig, d: ModuleDef) {
    cfg.modules.entry(d.id.to_string()).or_insert(ModulePerm {
        enabled: d.default_enabled,
        label: d.label.to_string(),
        detail: d.detail.to_string(),
    });
}