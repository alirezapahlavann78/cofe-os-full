import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import pg from 'pg';

/**
 * Offline/sandbox deployments point PRISMA_QUERY_ENGINE_LIBRARY at the bundled WASM engine
 * because native query-engine binaries cannot be downloaded there. In that mode a pg driver
 * adapter is constructed for the client (the generated default entry is switched to the wasm
 * runtime in that environment); production keeps the plain native client and never builds an
 * adapter.
 */
const useWasmEngine = process.env.PRISMA_QUERY_ENGINE_LIBRARY?.endsWith('.wasm') === true;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super(
      useWasmEngine
        ? {
            adapter: new PrismaPg(
              new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 }),
            ),
          }
        : {},
    );
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
