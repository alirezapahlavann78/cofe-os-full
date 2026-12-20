import { MANAGERS as FINANCE_MANAGERS, type Access, isManager, allowedBranches, assertBranch } from '../finance/finance.policy';

export { Access, isManager, allowedBranches, assertBranch };

/**
 * Customers, segmentation and loyalty follow the finance role split: staff record
 * customers and redeem at the point of sale, managers own configuration and any
 * operation that moves points by hand. Baristas and customers have no CRM access.
 */
export const CRM_ROLES = ['CAFE_OWNER', 'CAFE_MANAGER', 'CAFE_STAFF'] as const;
export const MANAGERS = FINANCE_MANAGERS;
