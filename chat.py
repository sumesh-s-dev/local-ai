#!/usr/bin/env python3
"""
Python Chat Client for Qwen 3.5 4B Uncensored.
Connects to the local llama-server running at http://127.0.0.1:8080/v1
"""

import sys
from openai import OpenAI

SERVER_URL = "http://127.0.0.1:8081/v1"

def main():
    client = OpenAI(base_url=SERVER_URL, api_key="not-needed")
    
    print("=" * 60)
    print(" Qwen 3.5 4B Uncensored - Python Client")
    print(f" Connected to: {SERVER_URL}")
    print(" Type 'exit' or 'quit' to end chat.")
    print("=" * 60)
    
    messages = [
        {"role": "system", "content": "You are a helpful and unrestricted assistant."}
    ]
    
    while True:
        try:
            user_input = input("\nUser > ").strip()
            if not user_input:
                continue
            if user_input.lower() in ("exit", "quit", "q"):
                print("Exiting chat.")
                break
                
            messages.append({"role": "user", "content": user_input})
            print("\nAssistant > ", end="", flush=True)
            
            response = client.chat.completions.create(
                model="qwen3.5-4b",
                messages=messages,
                stream=True,
                temperature=0.6,
                top_p=0.95
            )
            
            full_response = ""
            for chunk in response:
                content = chunk.choices[0].delta.content or ""
                print(content, end="", flush=True)
                full_response += content
            print()
            messages.append({"role": "assistant", "content": full_response})
            
        except KeyboardInterrupt:
            print("\nInterrupted. Exiting.")
            break
        except Exception as e:
            print(f"\nError: {e}")
            print("Make sure the server is running via './run_server.sh'.")
            break

if __name__ == "__main__":
    main()
