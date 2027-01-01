import './config/load-env';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import helmet from 'helmet';
import { parseCookies } from './common/auth/auth-cookies';
import { isAllowedBrowserOrigin } from './common/auth/origin-allowlist';
import { validateRouteAConfig } from './modules/route-a/route-a.config';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  // Fail closed at startup when Route A is enabled with invalid configuration
  // (production refusal, PAPER guard, HTTPS outside loopback, missing secrets).
  const routeAErrors = validateRouteAConfig(process.env);
  if (routeAErrors.length > 0) {
    throw new Error(`Route A configuration invalid: ${routeAErrors.join('; ')}`);
  }
  // rawBody keeps the exact bytes a provider signed, so webhook HMAC
  // verification is done over what was sent rather than a re-serialised object.
  const app = await NestFactory.create(AppModule, { rawBody: true });

  app.use(helmet());

  // Cookie parsing without an extra dependency. HttpOnly auth cookies are read here.
  app.use((req: any, _res: any, next: () => void) => {
    req.cookies = parseCookies(req.headers?.cookie);
    next();
  });

  app.enableCors({
    origin: (origin, callback) => {
      if (isAllowedBrowserOrigin(origin)) return callback(null, true);
      return callback(new Error(`Origin not allowed by CORS: ${origin}`), false);
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    credentials: true,
  });

  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
  app.setGlobalPrefix('api');

  const port = process.env.PORT || 8031;
  const host = process.env.HOST || '0.0.0.0';

  if (process.env.NODE_ENV !== 'production' && process.env.SWAGGER_ENABLED !== 'false') {
    const config = new DocumentBuilder()
      .setTitle('Strategy Factory API')
      .setDescription('Strategy Factory — strategy creation, configuration, validation, documentation and canonical publication to Kuber Alpha. Trading execution/operations are owned by Kuber Alpha.')
      .setVersion('1.0.0')
      .addBearerAuth()
      .addTag('auth')
      .addTag('strategies')
      .addTag('compiler')
      .addTag('llm')
      .addTag('users')
      .addTag('roles')
      .addTag('templates')
      .addTag('adjustments')
      .addTag('outputs')
      .addTag('versions')
      .addTag('validation')
      .addTag('external-sources')
      .addTag('rule-templates')
      .addTag('ai-strategy')
      .addTag('strategy-sync')
      .addTag('risk-governance')
      .addTag('integration-settings')
      .addTag('integration-docs')
      .addTag('connectivity')
      .addTag('engine-registry')
      .addTag('market-data')
      .addTag('rule-evaluator')
      .addTag('strategy-testing')
      .addTag('backtest')
      .addTag('monitoring')
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
    logger.log(`Swagger docs available at http://localhost:${port}/api/docs`);
  }

  await app.listen(port, host);
  logger.log(`Strategy Factory API running on http://localhost:${port}/api`);
  logger.log(`LAN access (bind ${host}): http://<this-machine-ip>:${port}/api`);
}
bootstrap();
