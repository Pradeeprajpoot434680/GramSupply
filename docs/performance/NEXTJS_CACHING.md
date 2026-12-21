# Next.js caching

The build retains static rendering for existing public pages and dynamic reads for authenticated data. Private responses use the shared no-store wrapper where applicable. Shared category metadata uses the optional Redis adapter with its own transactional generation. Authorization of category media runs against PostgreSQL. CDN settings and cache headers still need hosted verification.
