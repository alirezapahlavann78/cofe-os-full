import { describe, it, expect } from 'vitest';
import { canTransition, getValidNextStatuses, isTerminalStatus, VALID_TRANSITIONS, TERMINAL_STATUSES } from '../../src/orders/policies/order-transition.policy';
import { OrderStatus } from '@cafe/contracts/orders';

describe('OrderTransitionPolicy', () => {
  describe('canTransition', () => {
    it('should allow valid forward transitions', () => {
      expect(canTransition(OrderStatus.PENDING, OrderStatus.CONFIRMED)).toBe(true);
      expect(canTransition(OrderStatus.CONFIRMED, OrderStatus.PREPARING)).toBe(true);
      expect(canTransition(OrderStatus.PREPARING, OrderStatus.READY)).toBe(true);
      expect(canTransition(OrderStatus.READY, OrderStatus.OUT_FOR_DELIVERY)).toBe(true);
      expect(canTransition(OrderStatus.OUT_FOR_DELIVERY, OrderStatus.DELIVERED)).toBe(true);
      expect(canTransition(OrderStatus.DELIVERED, OrderStatus.COMPLETED)).toBe(true);
    });

    it('should allow cancellation from active statuses', () => {
      expect(canTransition(OrderStatus.PENDING, OrderStatus.CANCELLED)).toBe(true);
      expect(canTransition(OrderStatus.CONFIRMED, OrderStatus.CANCELLED)).toBe(true);
      expect(canTransition(OrderStatus.PREPARING, OrderStatus.CANCELLED)).toBe(true);
      expect(canTransition(OrderStatus.READY, OrderStatus.CANCELLED)).toBe(true);
      expect(canTransition(OrderStatus.OUT_FOR_DELIVERY, OrderStatus.CANCELLED)).toBe(true);
    });

    it('should allow rejection from PENDING', () => {
      expect(canTransition(OrderStatus.PENDING, OrderStatus.REJECTED)).toBe(true);
    });

    it('should not allow same status transition', () => {
      expect(canTransition(OrderStatus.PENDING, OrderStatus.PENDING)).toBe(false);
      expect(canTransition(OrderStatus.CONFIRMED, OrderStatus.CONFIRMED)).toBe(false);
    });

    it('should not allow transitions from terminal statuses', () => {
      for (const terminal of TERMINAL_STATUSES) {
      for (const status of Object.values(OrderStatus) as OrderStatus[]) {
          if (status !== terminal) {
            expect(canTransition(terminal, status)).toBe(false);
          }
        }
      }
    });

    it('should not allow invalid forward transitions', () => {
      expect(canTransition(OrderStatus.PENDING, OrderStatus.PREPARING)).toBe(false);
      expect(canTransition(OrderStatus.PENDING, OrderStatus.READY)).toBe(false);
      expect(canTransition(OrderStatus.CONFIRMED, OrderStatus.READY)).toBe(false);
      expect(canTransition(OrderStatus.CONFIRMED, OrderStatus.DELIVERED)).toBe(false);
      expect(canTransition(OrderStatus.PREPARING, OrderStatus.COMPLETED)).toBe(false);
      expect(canTransition(OrderStatus.READY, OrderStatus.COMPLETED)).toBe(false);
      expect(canTransition(OrderStatus.DELIVERED, OrderStatus.CANCELLED)).toBe(false);
    });

    it('should not allow rejection from non-PENDING statuses', () => {
      expect(canTransition(OrderStatus.CONFIRMED, OrderStatus.REJECTED)).toBe(false);
      expect(canTransition(OrderStatus.PREPARING, OrderStatus.REJECTED)).toBe(false);
    });
  });

  describe('getValidNextStatuses', () => {
    it('should return valid next statuses for PENDING', () => {
      const valid = getValidNextStatuses(OrderStatus.PENDING);
      expect(valid).toContain(OrderStatus.CONFIRMED);
      expect(valid).toContain(OrderStatus.CANCELLED);
      expect(valid).toContain(OrderStatus.REJECTED);
      expect(valid).toHaveLength(3);
    });

    it('should return empty array for terminal statuses', () => {
      expect(getValidNextStatuses(OrderStatus.COMPLETED)).toHaveLength(0);
      expect(getValidNextStatuses(OrderStatus.CANCELLED)).toHaveLength(0);
      expect(getValidNextStatuses(OrderStatus.REJECTED)).toHaveLength(0);
    });
  });

  describe('isTerminalStatus', () => {
    it('should return true for terminal statuses', () => {
      expect(isTerminalStatus(OrderStatus.COMPLETED)).toBe(true);
      expect(isTerminalStatus(OrderStatus.CANCELLED)).toBe(true);
      expect(isTerminalStatus(OrderStatus.REJECTED)).toBe(true);
    });

    it('should return false for active statuses', () => {
      expect(isTerminalStatus(OrderStatus.PENDING)).toBe(false);
      expect(isTerminalStatus(OrderStatus.CONFIRMED)).toBe(false);
      expect(isTerminalStatus(OrderStatus.PREPARING)).toBe(false);
      expect(isTerminalStatus(OrderStatus.READY)).toBe(false);
      expect(isTerminalStatus(OrderStatus.OUT_FOR_DELIVERY)).toBe(false);
      expect(isTerminalStatus(OrderStatus.DELIVERED)).toBe(false);
    });
  });

  describe('VALID_TRANSITIONS', () => {
    it('should have all statuses as keys', () => {
      for (const status of Object.values(OrderStatus) as OrderStatus[]) {
        expect(VALID_TRANSITIONS[status]).toBeDefined();
      }
    });

    it('should not have self-transitions', () => {
      for (const [from, toList] of Object.entries(VALID_TRANSITIONS) as [OrderStatus, OrderStatus[]][]) {
        expect(toList).not.toContain(from);
      }
    });
  });
});
