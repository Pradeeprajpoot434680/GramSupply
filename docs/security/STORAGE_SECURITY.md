# Storage security

Sensitive files are served through scoped application routes. Object keys are validated, uploads are converted through the existing image pipeline, and the hosted adapter uses HTTPS, timeouts and redirect rejection. Local integration checks exercise the SeaweedFS storage contract. Confirm the hosted bucket is private and unrelated actors cannot fetch protected objects before release. See [image storage](../IMAGE_STORAGE.md) and [Supabase setup](../SUPABASE_SETUP.md).
