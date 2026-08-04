import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common'
import { ServeStaticModule } from '@nestjs/serve-static'
import { basename, join, sep } from 'node:path'
import { AuthModule } from './auth/auth.module'
import { environment } from './config/environment'
import { DatabaseModule } from './database/database.module'
import { HealthController } from './health.controller'
import { ExchangeRatesModule } from './exchange-rates/exchange-rates.module'
import { OriginMiddleware } from './security/origin.middleware'
import { SyncModule } from './sync/sync.module'
import { SharesModule } from './shares/shares.module'

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    SyncModule,
    SharesModule,
    ExchangeRatesModule,
    ServeStaticModule.forRoot({
      rootPath: environment.staticRoot ?? join(process.cwd(), 'public'),
      serveStaticOptions: {
        setHeaders(response, filePath) {
          const fileName = basename(filePath)
          if (fileName === 'sw.js' || fileName === 'manifest.webmanifest' || fileName === 'index.html') {
            response.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
          } else if (filePath.includes(`${sep}assets${sep}`)) {
            response.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
          }
        },
      },
    }),
  ],
  controllers: [HealthController],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(OriginMiddleware).forRoutes({ path: '{*path}', method: RequestMethod.ALL })
  }
}
