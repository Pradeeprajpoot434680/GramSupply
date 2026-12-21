# Master product catalog

Categories form a tree. Admin writes reject cycles and preserve rows on deactivation. Brands have normalized unique names. A brand is optional for a product. SKU and optional barcode are globally unique.

A master product describes one sellable package. For a 120-pack carton of 100 g Parle-G packets use base unit GRAM, unit quantity 100, packaging CARTON and units per package 120. One inventory unit represents the full carton. A single packet and a 12-pack are separate master products. The normalized name, brand, base unit, quantity, packaging and count form the package identity. Categories organize products and can be changed without changing that identity.

The admin creates or updates product details, package dimensions, optional package MRP, HSN, tax rate, activation and gallery images. A package identity with listings is fixed. A seller may list active products in active category branches with active or absent brands. Store prices are validated against a configured MRP for the same unit. Product deactivation hides the item from new listing searches while preserving listings and history.

A product request includes the requested package and optional barcode, category, brand and private image. An admin can link an equivalent active SKU, create a distinct package, or reject with remarks. Review is atomic and a terminal decision cannot be repeated. Approval never creates a seller listing.
