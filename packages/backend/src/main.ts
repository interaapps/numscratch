import 'reflect-metadata'
import 'dotenv/config'
import { NestFactory } from '@nestjs/core'
import cookieParser from 'cookie-parser'
import { json, urlencoded } from 'express'
import helmet from 'helmet'
import { AppModule } from './app.module'
import { environment, validateEnvironment } from './config/environment'

async function bootstrap(): Promise<void> {
  validateEnvironment()
  const app = await NestFactory.create(AppModule, { bodyParser: false })
  app.setGlobalPrefix('api/v1')
  app.use(json({ limit: '2mb' }))
  app.use(urlencoded({ extended: true, limit: '2mb' }))
  app.use(cookieParser(environment.cookies.secret))
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          connectSrc: ["'self'"],
          fontSrc: ["'self'", 'data:'],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          imgSrc: ["'self'", 'data:', 'https:'],
          objectSrc: ["'none'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
        },
      },
      crossOriginEmbedderPolicy: false,
      strictTransportSecurity:
        environment.nodeEnv === 'production'
          ? { maxAge: 31_536_000, includeSubDomains: true, preload: true }
          : false,
    }),
  )
  app.enableShutdownHooks()
  await app.listen(environment.port, '0.0.0.0')
}

void bootstrap()
