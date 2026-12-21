# CSV listing import

Download the CSV template from the seller import screen. Use UTF-8 and the exact header order `master_product_sku,selling_price,stock,minimum_order_quantity,low_stock_threshold,seller_sku`. Initial limits are 128 KB and 200 rows. `PRODUCT_IMPORT_MAX_ROWS` can lower the row limit. Preview resolves master SKUs, validates fields and reports existing or repeated listings, unknown SKUs, unavailable products and price discrepancies.

Confirmation rechecks the uploaded data and current database state. Valid rows are written in one bounded transaction with their initial stock movements. Existing listings keep their prices and stock. Store-level uniqueness makes retrying the same confirmation safe. A repeat reports already-listed rows as skipped. Delivery costs are resolved again at confirmation, including explicit zero and the current platform default. Invalid rows can be downloaded as a spreadsheet-safe CSV report.
