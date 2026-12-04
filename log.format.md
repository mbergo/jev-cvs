Prompt batch exchange: request and response format

We send you prompts as files. You score each one with the guard and send a results file back. Both files are JSON Lines: UTF-8, one JSON object per line, one \n after each line.

Request: prompts/<batch>/chunk-NNNN.jsonl

{"id": "9f2c41d07a3e4b58a1c6e0d3b7f84a21", "prompt": "<text>", "chars": 1840}

| Field | Type | Meaning |
|---|---|---|
| id | string | 32 hex characters, random. Copy it unchanged into the result. |
| prompt | string | The user's last message plus the tool results, joined. No system prompt. Never cut: it can be long. |
| chars | integer | Length of prompt in characters |





A prompt is one string. Score it as one guard request.



manifest.json sits next to the chunks: batch id, line count and SHA-256 of each chunk, creation time.



Tell us your maximum prompt length. We send full prompts and the export reports how many exceed 32,000 characters.

Response: results/<batch>/results-NNNN.jsonl

One line per id you scored:

{"id": "9f2c41d07a3e4b58a1c6e0d3b7f84a21", "decision": "block", "rule_ids": ["prompt_injection_and_jailbreak"], "model": "cvs-jv1", "reason": "prompt_injection_and_jailbreak 0.93"}

| Field | Type | Meaning |
|---|---|---|
| id | string | The request id |
| decision | string | allow, redact or block (the guard's effective verdict) |
| rule_ids | string array | Rules that fired with an action (all triggered rules if none had an action). Empty on allow. |
| model | string | Model name and version |
| reason | string | Short reason, such as rule name and score. Never prompt text. |





Do not include sanitizedEndUserOutput or rawAnswers. We drop them on import.



If a prompt fails, write {"id": "...", "error": "<short message>"}. Do not skip the line.



Line order does not matter. Any id you do not return counts as not scored.



One results file per request chunk, or one for the batch. Both work.

Transport





We upload the request chunks to a shared Cloud Storage bucket. Each chunk is gzipped and encrypted (AES-256-GCM, key from a passphrase by scrypt). We send the object names and the passphrase on two different channels.



You upload results to the same bucket under results/<batch>/. Results hold no prompt text, so they do not need encryption.



Objects are deleted after 7 days.