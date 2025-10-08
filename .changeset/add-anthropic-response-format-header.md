---
"@writers-block/ai-providers": patch
---

Ensure Anthropic JSON mode requests include the required `response-format-1` beta header so the API accepts JSON schema instructions, even when custom default headers are supplied.
