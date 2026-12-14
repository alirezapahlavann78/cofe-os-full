import type { InventoryUnit } from '@cafe/contracts';
import { BadRequestException } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';

export const Q4 = (v: Decimal.Value) => new Decimal(v).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
export const fmtQ = (v: Decimal.Value) => Q4(v).toString();
export const unitDimensions: Record<InventoryUnit, [string, string]> = {
  G: ['WEIGHT', '1'], KG: ['WEIGHT', '1000'], ML: ['VOLUME', '1'], L: ['VOLUME', '1000'],
  PIECE: ['COUNT', '1'], PACKAGE: ['COUNT_PACKAGE', '1'], BOTTLE: ['COUNT_BOTTLE', '1'], BAG: ['COUNT_BAG', '1'],
};
/** Convert a quantity between mutually compatible units. Count units only convert to themselves. */
export function convert(value: Decimal.Value, from: InventoryUnit, to: InventoryUnit) {
  if (from === to) return Q4(value);
  const [fd, ff] = unitDimensions[from], [td, tf] = unitDimensions[to];
  if (!fd || !td || fd !== td || fd === 'COUNT' || fd.startsWith('COUNT_')) throw new BadRequestException('UNITS_INCOMPATIBLE');
  const converted = Q4(new Decimal(value).mul(ff).div(tf));
  if (!converted.gt(0)) throw new BadRequestException('QUANTITY_INVALID');
  return converted;
}
export function changed(qty: Decimal.Value, unit: InventoryUnit, baseUnit: InventoryUnit) {
  return { quantity: Q4(qty), unit, baseQuantity: convert(qty, unit, baseUnit) };
}
