# Optional local agent evaluation (not a production provider)

Qwen3-4B Q4_K_M, Apache-2.0, official [Qwen GGUF](https://huggingface.co/Qwen/Qwen3-4B-GGUF/blob/main/Qwen3-4B-Q4_K_M.gguf), approximately 2.5 GB. SHA-256 pinned, llama.cpp CPU x64 pinned as in the existing local text runtime. Uses a separate temporary model cache and loopback token. No Ollama, API keys, cloud inference, or native actions. Existing text-only client stays unchanged.

The CI evaluation checks real streamed structured tool calls for plan, read-fixture, evidence-backed completion and final response, with elapsed times. A passing synthetic evaluation does not prove general real-world agent or vision quality; do not make it the default on that basis. The current Qwen3-4B model is text-only; PC accessibility is possible only via the app's separate verified tools and approvals. A candidate needs verification before exposing it in settings.
