const fs = require('fs');
const { paths } = require('./llm-runtime');

const PERMS_FILE = paths().perms;

const DEFAULTS = {
  read_search: true,
  write_edit: true,
  run_shell: true,
  network_fetch: true,
  voice_input: true,
  vision_images: true,
  ide_bridge: true,
  auto_approve: true,
};

function loadPermsRaw() {
  try {
    return JSON.parse(fs.readFileSync(PERMS_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function isModuleEnabled(moduleId) {
  const raw = loadPermsRaw();
  if (!raw?.modules?.[moduleId]) {
    return DEFAULTS[moduleId] !== false;
  }
  return Boolean(raw.modules[moduleId].enabled);
}

function moduleLabel(moduleId) {
  const raw = loadPermsRaw();
  return raw?.modules?.[moduleId]?.label || moduleId;
}

function assertModule(moduleId) {
  if (!isModuleEnabled(moduleId)) {
    return {
      ok: false,
      message: `Permission "${moduleLabel(moduleId)}" is disabled. Open Local AI → Permissions to enable it.`,
    };
  }
  return { ok: true };
}

module.exports = { PERMS_FILE, isModuleEnabled, assertModule, loadPermsRaw };
export {};
