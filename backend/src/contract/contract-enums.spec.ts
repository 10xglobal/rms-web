import { $Enums } from '@prisma/client';
import * as contract from './types';

/** Every Prisma enum must list exactly the values of its contract list, in the same order. */
const pairs: [string, Record<string, string>, readonly string[]][] = [
  ['Role', $Enums.Role, contract.ROLES],
  ['UserStatus', $Enums.UserStatus, contract.USER_STATUSES],
  ['UnitStatus', $Enums.UnitStatus, contract.UNIT_STATUSES],
  ['UnitType', $Enums.UnitType, contract.UNIT_TYPES],
  ['TenantStatus', $Enums.TenantStatus, contract.TENANT_STATUSES],
  ['IdType', $Enums.IdType, contract.ID_TYPES],
  ['LeaseStatus', $Enums.LeaseStatus, contract.LEASE_STATUSES],
  ['InvoiceType', $Enums.InvoiceType, contract.INVOICE_TYPES],
  ['InvoiceStatus', $Enums.InvoiceStatus, contract.INVOICE_STATUSES],
  ['PaymentMethod', $Enums.PaymentMethod, contract.PAYMENT_METHODS],
  ['PaymentStatus', $Enums.PaymentStatus, contract.PAYMENT_STATUSES],
  ['ReceiptStatus', $Enums.ReceiptStatus, contract.RECEIPT_STATUSES],
  ['ReversalReasonType', $Enums.ReversalReasonType, contract.REVERSAL_REASON_TYPES],
  ['AllocationTarget', $Enums.AllocationTarget, contract.ALLOCATION_TARGETS],
  ['LedgerEntryType', $Enums.LedgerEntryType, contract.LEDGER_ENTRY_TYPES],
  ['PenaltyStatus', $Enums.PenaltyStatus, contract.PENALTY_STATUSES],
  ['MaintenanceStatus', $Enums.MaintenanceStatus, contract.MAINTENANCE_STATUSES],
  ['MaintenancePriority', $Enums.MaintenancePriority, contract.MAINTENANCE_PRIORITIES],
  ['CostLineType', $Enums.CostLineType, contract.COST_LINE_TYPES],
  ['InventoryCategory', $Enums.InventoryCategory, contract.INVENTORY_CATEGORIES],
  ['ItemCondition', $Enums.ItemCondition, contract.ITEM_CONDITIONS],
  ['InspectionType', $Enums.InspectionType, contract.INSPECTION_TYPES],
  ['InspectionStatus', $Enums.InspectionStatus, contract.INSPECTION_STATUSES],
  ['SignerType', $Enums.SignerType, contract.SIGNER_TYPES],
  ['SignatureSubject', $Enums.SignatureSubject, contract.SIGNATURE_SUBJECTS],
  ['SettlementStatus', $Enums.SettlementStatus, contract.SETTLEMENT_STATUSES],
  ['NotificationChannel', $Enums.NotificationChannel, contract.NOTIFICATION_CHANNELS],
  ['NotificationStatus', $Enums.NotificationStatus, contract.NOTIFICATION_STATUSES],
  ['NotificationEvent', $Enums.NotificationEvent, contract.NOTIFICATION_EVENTS],
  ['AuditAction', $Enums.AuditAction, contract.AUDIT_ACTIONS],
];

describe('database enums match the API contract', () => {
  it.each(pairs)('%s', (_name, prismaEnum, contractList) => {
    expect(Object.values(prismaEnum)).toEqual([...contractList]);
  });
});
