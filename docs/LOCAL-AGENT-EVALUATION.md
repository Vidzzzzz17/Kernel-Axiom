# Optional local agent evaluation (not a production provider)

Qwen3-4B Q4_K_M, Apache-2.0, official [Qwen GGUF](https://huggingface.co/Qwen/Qwen3-4B-GGUF/blob/main/Qwen3-4B-Q4_K_M.gguf), approximately 2.5 GB. SHA-256 pinned, llama.cpp CPU x64 pinned as in the existing local text runtime. Uses a separate temporary model cache and loopback token. No Ollama, API keys, cloud inference, or native actions. Existing text-only client stays unchanged.

The CI evaluation checks real streamed structured tool calls for plan, read-fixture, evidence-backed completion and final response, with elapsed times. A passing synthetic evaluation does not prove general real-world agent or vision quality; do not make it the default on that basis. The current Qwen3-4B model is text-only; PC accessibility is possible only via the app's separate verified tools and approvals. A candidate needs verification before exposing it in settings.

## December 30 evaluation result

The pinned 4B CPU model downloaded and produced genuine structured plan, read_file and complete_task calls after phase-scoping. The final trial at commit 2b74e14, [evaluation 52814294343](https://github.com/Vidzzzzz17/Kernel-Axiom/actions/runs/52814294343), generated plan in 6.07s, read in 5.38s, completion in 6.73s and a repair in 3.68s on a CI runner. It quoted only "42" twice, which the production provenance gate rejected because the observed full result was longer and the short substring alone was not sufficient evidence. No completion was accepted; no actual PC/file operation was executed. The model remains evaluation-only, not an available production agent or a fallback. The existing verified no-Ollama local text model remains available. Do not relax evidence requirements merely to make this model pass.
