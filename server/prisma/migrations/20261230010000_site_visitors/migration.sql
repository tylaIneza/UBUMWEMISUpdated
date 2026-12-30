-- Website visitors for the dashboard: one row per IP address (hashed). A new, separate table; no existing table is touched.
CREATE TABLE `site_visitors` (
  `ipHash` CHAR(64) NOT NULL,
  `firstSeenAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `lastSeenAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `tenantCheckAt` DATETIME(3) NULL,
  INDEX `site_visitors_lastSeenAt_idx`(`lastSeenAt`),
  INDEX `site_visitors_tenantCheckAt_idx`(`tenantCheckAt`),
  PRIMARY KEY (`ipHash`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
