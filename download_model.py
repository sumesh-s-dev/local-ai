import sys
import os
from huggingface_hub import hf_hub_download

REPO_ID = "HauhauCS/Qwen3.5-4B-Uncensored-HauhauCS-Aggressive"
LOCAL_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "models"))

def download():
    os.makedirs(LOCAL_DIR, exist_ok=True)
    files = [
        "Qwen3.5-4B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf",
        "mmproj-Qwen3.5-4B-Uncensored-HauhauCS-Aggressive-BF16.gguf"
    ]
    print(f"Downloading model files to {LOCAL_DIR}...")
    for filename in files:
        target_path = os.path.join(LOCAL_DIR, filename)
        if os.path.exists(target_path):
            print(f"File {filename} already exists, skipping download.")
            continue
        print(f"Downloading {filename}...")
        hf_hub_download(
            repo_id=REPO_ID,
            filename=filename,
            local_dir=LOCAL_DIR
        )
        print(f"Downloaded {filename} successfully.")

if __name__ == "__main__":
    download()
