# Shopkeeper marketplace

The authenticated shopkeeper homepage lists active categories, nearby wholesalers, eligible listings and recent product views. Nearby stores have list and on-demand Leaflet map views. Store pages show public shopping details, hours and products. Product pages show the actual package and a comparison of other nearby offers for the same master product. Recent listing views are bounded to twelve per account. Recent search terms are bounded to five in browser storage under the signed-in user’s own key.

## Location and search

The profile stores an optional selected address ID. Selection checks address ownership. Deleting the selected address returns discovery to the owned default address. An address without coordinates shows an empty state and asks for a map pin. GPS runs after a button press, and users can edit the pin or enter coordinates directly. Radius defaults to 20 km and remains within the existing configured range.

The shared PostGIS function applies index-backed `ST_DWithin` and sorts by `ST_Distance`. Scope requires a verified active store and verified active wholesaler. This is straight-line distance. Normal business hours can be filtered separately. The shopper projection excludes seller contact details, legal identifiers and private inventory history. Product searches further validate category ancestry, brand and product status, listing status and stock. Search uses bounded parameterized case-insensitive terms across product name, description, brand, category, SKU, barcode and store. Filters and sorting run on the server. A comparison uses one exact master product ID and sorts by the package total, including its delivery charge.

The application keeps account, address, cart, wishlist and location-dependent data private. Image access follows the same shopping scope for product and store images. Product request images retain seller-owner and admin access only.
