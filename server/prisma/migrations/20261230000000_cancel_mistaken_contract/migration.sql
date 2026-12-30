-- A contract entered by mistake can be cancelled: it stays on record (status TERMINATED, cancelledAt set) but its
-- dates no longer hold the room, so the right contract can be registered for the same days.
-- Only adds an empty column and replaces the two overlap triggers; no existing row is changed.
ALTER TABLE `contracts` ADD COLUMN `cancelledAt` DATETIME(3) NULL;

DROP TRIGGER `trg_contract_overlap_insert`;
CREATE TRIGGER `trg_contract_overlap_insert` BEFORE INSERT ON `contracts` FOR EACH ROW
BEGIN
  IF NEW.`status` <> 'DRAFT' AND NEW.`cancelledAt` IS NULL AND EXISTS (
       SELECT 1 FROM `contracts` c WHERE c.`roomId` = NEW.`roomId` AND c.`status` <> 'DRAFT' AND c.`cancelledAt` IS NULL
         AND c.`startDate` <= COALESCE(NEW.`terminatedOn`, NEW.`endDate`)
         AND COALESCE(c.`terminatedOn`, c.`endDate`) >= NEW.`startDate`) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RPMS: contract dates overlap another contract for this room';
  END IF;
END;

DROP TRIGGER `trg_contract_overlap_update`;
CREATE TRIGGER `trg_contract_overlap_update` BEFORE UPDATE ON `contracts` FOR EACH ROW
BEGIN
  IF NEW.`cancelledAt` IS NOT NULL AND NEW.`status` <> 'TERMINATED' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RPMS: a cancelled contract cannot be reopened';
  END IF;
  IF NEW.`status` <> 'DRAFT' AND NEW.`cancelledAt` IS NULL
     AND (OLD.`status` = 'DRAFT' OR OLD.`cancelledAt` IS NOT NULL
          OR NOT (NEW.`startDate` <=> OLD.`startDate`) OR NOT (NEW.`endDate` <=> OLD.`endDate`)
          OR NOT (NEW.`roomId` <=> OLD.`roomId`)
          OR (NEW.`terminatedOn` IS NOT NULL AND OLD.`terminatedOn` IS NOT NULL AND NEW.`terminatedOn` > OLD.`terminatedOn`))
     AND EXISTS (
       SELECT 1 FROM `contracts` c WHERE c.`roomId` = NEW.`roomId` AND c.`status` <> 'DRAFT' AND c.`cancelledAt` IS NULL AND c.`id` <> NEW.`id`
         AND c.`startDate` <= COALESCE(NEW.`terminatedOn`, NEW.`endDate`)
         AND COALESCE(c.`terminatedOn`, c.`endDate`) >= NEW.`startDate`) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RPMS: contract dates overlap another contract for this room';
  END IF;
END;
