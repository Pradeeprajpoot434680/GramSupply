# Backup Encryption

Each artifact uses AES-256-GCM with independent random nonces and binds the bundle and artifact names as authenticated data. The encrypted manifest records plaintext SHA-256 digests and sizes. Keep keys in an access-controlled secret manager with independent recovery access and record the key version outside the bundle. Retain old keys with their backup generation when rotating. Use an encrypted runner volume for plaintext database restore scratch space and restrict the runner and archive directory to the backup operator.
