import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common'
import { migrate } from 'drizzle-orm/mysql2/migrator'
import { drizzle, type MySql2Database } from 'drizzle-orm/mysql2'
import { createPool, type Pool } from 'mysql2/promise'
import { join } from 'node:path'
import { environment } from '../config/environment'
import * as schema from './schema'

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name)
  readonly pool: Pool
  readonly db: MySql2Database<typeof schema>

  constructor() {
    this.pool = createPool({
      uri: environment.databaseUrl,
      connectionLimit: 10,
      enableKeepAlive: true,
      timezone: 'Z',
    })
    this.db = drizzle(this.pool, { schema, mode: 'default' })
  }

  async onModuleInit(): Promise<void> {
    const migrationsFolder = join(__dirname, '..', '..', 'drizzle')
    await migrate(this.db, { migrationsFolder })
    this.logger.log('Database migrations are up to date')
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end()
  }
}
