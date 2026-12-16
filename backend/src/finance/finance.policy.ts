import { ForbiddenException, NotFoundException } from '@nestjs/common';

export const ALL_ROLES = ['CAFE_OWNER', 'CAFE_MANAGER', 'BARISTA', 'CAFE_STAFF'] as const;
export const MANAGERS = ['CAFE_OWNER', 'CAFE_MANAGER'] as const;
/** Staff record payments, run registers and file expenses; baristas have no finance access. */
export const FINANCE_ROLES = ['CAFE_OWNER', 'CAFE_MANAGER', 'CAFE_STAFF'] as const;

export interface Access {
  cafeId: string;
  userId: string;
  role: string;
}

export function isManager(access: Access) {
  return access.role === 'CAFE_OWNER' || access.role === 'CAFE_MANAGER';
}

interface BranchRow {
  id: string;
  name: string;
  currency: string;
}

/**
 * Managers see every active branch of the selected cafe. Non-managers are limited when explicit
 * BranchAccess grants exist — mirrors the inventory policy so both modules agree on visibility.
 */
export async function allowedBranches(
  tx: {
    branch: {
      findMany: (args: unknown) => Promise<BranchRow[]>;
    };
    cafeMembership: {
      findUnique: (args: unknown) => Promise<{ id: string } | null>;
    };
    branchAccess: {
      findMany: (args: unknown) => Promise<{ branchId: string }[]>;
    };
  },
  access: Access,
  branchIds?: string[],
): Promise<BranchRow[]> {
  const branches = await tx.branch.findMany({
    where: { cafeId: access.cafeId, isActive: true, ...(branchIds ? { id: { in: branchIds } } : {}) },
    select: { id: true, name: true, currency: true },
    orderBy: { name: 'asc' },
  });
  if (branchIds && branches.length !== new Set(branchIds).size) throw new NotFoundException('BRANCH_NOT_FOUND');
  if (isManager(access)) return branches;
  const membership = await tx.cafeMembership.findUnique({
    where: { userId_cafeId: { userId: access.userId, cafeId: access.cafeId } },
    select: { id: true },
  });
  if (!membership) throw new ForbiddenException();
  const grants = await tx.branchAccess.findMany({
    where: { cafeId: access.cafeId, membershipId: membership.id },
    select: { branchId: true },
  });
  if (!grants.length) return branches;
  const allowed = new Set(grants.map((g) => g.branchId));
  const visible = branches.filter((b) => allowed.has(b.id));
  if (branchIds && visible.length !== new Set(branchIds).size) throw new ForbiddenException('BRANCH_FORBIDDEN');
  return visible;
}

/** Resolve exactly one branch the actor may use, returning its currency for money records. */
export async function assertBranch(
  tx: Parameters<typeof allowedBranches>[0],
  access: Access,
  branchId: string,
): Promise<BranchRow> {
  const rows = await allowedBranches(tx, access, [branchId]);
  return rows[0];
}
