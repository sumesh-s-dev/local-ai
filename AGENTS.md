# Qwen 3.5 4B Uncensored - Local LLM Workspace

## Overview
This workspace hosts a fully private, local deployment of **Qwen3.5-4B-Uncensored-HauhauCS-Aggressive** powered by `llama.cpp` with Vulkan GPU acceleration on the **NVIDIA GeForce RTX 3050 6GB Laptop GPU**.

## Hardware & Acceleration
- **GPU**: NVIDIA RTX 3050 6GB (`Vulkan1` device)
- **CPU Fallback**: Intel Alder Lake AVX2 (`libggml-cpu-alderlake.so`)
- **Offload**: 99 layers offloaded to GPU by default (`-ngl 99`)
- **Context Size**: 8192 tokens

## Key Scripts & Binaries
- `./run_cli.sh`: Interactive terminal chat directly in bash.
- `./run_server.sh`: OpenAI-compatible API server and Web UI at `http://127.0.0.1:8081/v1`.
- `.venv/bin/python chat.py`: Streaming Python client connecting to `http://127.0.0.1:8081/v1`.
- `download_model.py`: Hugging Face model downloader.

## IDE Integrations
- **Antigravity IDE & VS Code**: Integrated with Continue extension (`~/.continue/config.json`) targeting `http://127.0.0.1:8081/v1`.
- **Cursor**: Configured via Settings -> Models -> Custom OpenAI endpoint (`http://127.0.0.1:8081/v1`).
- **Tasks**: `.vscode/tasks.json` defines pre-configured tasks for starting the server, terminal chat, and downloader.
