# Transactional outbox

Notification and account changes enqueue email in the same transaction. Image replacement and unlink enqueue storage deletion alongside reference removal. An upload registers a delayed storage deletion intent before its provider write. Registering the object reference and cancelling that cleanup intent are atomic. Failed or interrupted uploads remain eligible for reference-checked cleanup.

Email and storage rows carry stable identity and guarded lifecycle fields. Existing checkout, refund and settlement records remain the source of financial workflow state.
