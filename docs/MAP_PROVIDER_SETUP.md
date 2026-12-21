# Map provider setup

Configure `NEXT_PUBLIC_TILE_URL` with an HTTPS raster tile template containing `{z}`, `{x}` and `{y}`. Set `NEXT_PUBLIC_TILE_ATTRIBUTION` exactly as the tile provider requires. These values are public and require rebuilding the website. Use a browser-restricted key if the approved vendor requires a key. Verify quotas, caching rights, attribution and commercial use on the intended plan. [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/)

The default OpenStreetMap tile URL is convenient for development. Choose an approved tile plan or approved self-hosted tiles before public rollout. Browser geolocation and the native app share position during active use. The server enforces role scope, ownership, freshness and update limits. Tracking uses PostgreSQL and foreground polling. Background tracking across closed browsers and mobile screens is outside this implementation.
