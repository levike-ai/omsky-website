# Om & Sky chat backend

DigitalOcean Functions web action `chat/api` in namespace `omsky-chat` (lon1, id fn-9df0d133-4bf1-4a96-973d-f77f8f5d0970).
Public URL: https://faas-lon1-917a94a7.doserverless.co/api/v1/web/fn-9df0d133-4bf1-4a96-973d-f77f8f5d0970/chat/api

`doctl serverless deploy` cannot be used on this account (the shared namespace token is no longer supported and needs a namespace access key), so the action was deployed with the DigitalOcean MCP `functions-create-or-update-action` as ONE file.
To redeploy after edits, bundle first:

    python3 functions/bundle.py   # writes functions/dist/api-bundled.js (knowledge.json inlined)

then update the action `chat/api` with that file (runtime nodejs:22, annotations web-export=true, web-custom-options=true).

## Environment variables (set on the function, never in the browser)
- OPENAI_API_KEY — turns on AI replies (OpenAI, model gpt-4o-mini by default)
- XAI_API_KEY — alternative AI provider (xAI, OpenAI-compatible, https://api.x.ai/v1)
- AI_PROVIDER — optional: openai | xai | scripted (force the guided fallback)
- AI_MODEL — optional model override
- AI_BASE_URL — optional base URL override for any OpenAI-compatible provider
- AI_API_KEY — optional key for a custom OpenAI-compatible provider (used with AI_BASE_URL)
- RESEND_API_KEY — turns on email delivery via Resend
- RESEND_FROM_EMAIL — verified Resend sender, e.g. "Om & Sky website <chat@yourdomain>" (required for email)
- LEAD_TO_EMAIL — optional, default omskylimited@yahoo.co.uk
- ALLOWED_ORIGINS — comma-separated extra browser origins allowed by CORS (e.g. the preview URL)

Without an AI key the endpoint uses the scripted guided flow. Without RESEND_API_KEY / RESEND_FROM_EMAIL the submit endpoints return emailStatus "not_configured" and the visitor still gets the WhatsApp button.
