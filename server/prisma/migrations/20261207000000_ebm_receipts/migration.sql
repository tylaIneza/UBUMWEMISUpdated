-- EBM receipts: a tenant's monthly EBM receipt (PDF) is a document with category EBM_RECEIPT and the rent month it covers.
ALTER TABLE `documents`
  ADD COLUMN `period` DATE NULL AFTER `category`,
  ADD INDEX `documents_entityType_entityId_category_period_idx` (`entityType`, `entityId`, `category`, `period`);
