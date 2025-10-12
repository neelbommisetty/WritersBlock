---
"ai-providers": patch
---

- stop sending the deprecated `anthropic-beta: response-format-1` header and preserve any caller-provided headers so Claude 3.5 Sonnet requests succeed again
