# Trade image storage

## Local object service

Run `docker compose up -d --wait object-storage` for the pinned SeaweedFS S3 service. It binds to loopback port 9000 and stores objects in the `objectdata` named volume. Set `STORAGE_PROVIDER=local` with `LOCAL_STORAGE_ENDPOINT`, `LOCAL_STORAGE_ACCESS_KEY`, `LOCAL_STORAGE_SECRET_KEY` and `LOCAL_STORAGE_BUCKET` from `.env.example`. Keep the Compose credentials and the application credentials consistent. The server uses signed S3 operations. The local adapter only accepts loopback endpoints. [SeaweedFS single-node and Docker setup](https://github.com/seaweedfs/seaweedfs#docker)

## Hosted configuration

Set `STORAGE_PROVIDER=supabase` with server-only `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_TRADE_BUCKET` for a private bucket. Use separate databases and object stores per environment. Keep all signing credentials out of browser bundles. [Supabase bucket access](https://supabase.com/docs/guides/storage/buckets/fundamentals)

## Application behavior

Both adapters support upload, read, replacement and deletion. The image service validates JPEG, PNG and WebP content, dimension and size, strips metadata, and normalizes to WebP. Use `TRADE_IMAGE_MAX_BYTES` for a lower limit than 2 MB. Product galleries support up to eight images and one primary image.

Stores and product images are served through authenticated app routes. A shopper can read only marketplace-visible product and store images. Product request images remain private to the seller who submitted them and administrators. Storage paths are server generated. The service attempts to remove newly uploaded objects when a database write fails and removes replaced objects after commit. Failed cleanup paths are logged.
