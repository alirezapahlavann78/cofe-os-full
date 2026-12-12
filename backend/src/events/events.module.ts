import { Module } from '@nestjs/common';

import { OrderEventEmitter, orderEventEmitter } from './order-events';

@Module({
  providers: [
    {
      provide: OrderEventEmitter,
      useValue: orderEventEmitter,
    },
  ],
  exports: [OrderEventEmitter],
})
export class EventsModule {}