import { OPERATIONS_ZONE } from '@cafe/contracts/orders';
import { TZDate } from '@date-fns/tz';

export function midnight(day: string, offset = 0) {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(new TZDate(year, month - 1, date + offset, OPERATIONS_ZONE).getTime());
}
