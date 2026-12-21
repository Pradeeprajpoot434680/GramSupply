CREATE INDEX "Delivery_readyAt_id_idx" ON "Delivery"("readyAt", "id");
CREATE INDEX "Delivery_partner_readyAt_id_idx" ON "Delivery"("currentDeliveryPartnerId", "readyAt", "id");
CREATE INDEX "CashCollection_collectedAt_id_idx" ON "CashCollection"("collectedAt", "id");
