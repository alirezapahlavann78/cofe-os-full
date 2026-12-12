import {
  KITCHEN_STATUSES,
  OPERATIONS_ZONE,
  ORDER_STATUSES,
  type DashboardSummary,
  type OrderStatus,
} from '@cafe/contracts/orders';
import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../prisma/prisma.service';
import { midnight } from '../operational-day';

interface Bucket {
  status: OrderStatus;
  hour: number | null;
  count: number;
  overdue: number;
}

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}
  async summary(cafeId: string, now = new Date()): Promise<DashboardSummary> {
    const day = new Intl.DateTimeFormat('sv-SE', { timeZone: OPERATIONS_ZONE }).format(now);
    const start = midnight(day);
    // Prisma timestamps are UTC without time zone. Keep earlier open tickets in the live queue only.
    const rows = await this.prisma.$queryRaw<Bucket[]>`
    SELECT status,
      CASE WHEN "createdAt">=${start}::timestamptz AT TIME ZONE 'UTC'
      THEN extract(hour FROM "createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${OPERATIONS_ZONE})::int END AS hour,
      count(*)::int AS count,
      (count(*) FILTER (WHERE status IN ('PENDING','CONFIRMED','PREPARING') AND "estimatedPreparationTime">0
        AND "createdAt"+"estimatedPreparationTime"*interval '1 minute' < ${now}::timestamptz AT TIME ZONE 'UTC'))::int AS overdue
    FROM "Order" WHERE "cafeId"=${cafeId} AND "deletedAt" IS NULL
      AND "createdAt"<=${now}::timestamptz AT TIME ZONE 'UTC'
      AND ("createdAt">=${start}::timestamptz AT TIME ZONE 'UTC' OR status IN ('PENDING','CONFIRMED','PREPARING','READY'))
    GROUP BY 1,2`;
    const distribution = Object.fromEntries(
      ORDER_STATUSES.map((s) => [s, 0]),
    ) as DashboardSummary['distribution'];
    const queue = { PENDING: 0, CONFIRMED: 0, PREPARING: 0, READY: 0 };
    const hourly: number[] = Array(24).fill(0);
    let today = 0,
      overdue = 0;
    for (const row of rows) {
      if (row.hour !== null) {
        today += row.count;
        hourly[row.hour] += row.count;
        distribution[row.status] += row.count;
      }
      for (const s of KITCHEN_STATUSES) if (row.status === s) queue[s] += row.count;
      overdue += row.overdue;
    }
    return { asOf: now.toISOString(), today, hourly, distribution, queue, overdue };
  }
}
