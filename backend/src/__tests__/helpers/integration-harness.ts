/**
 * Shared real-stack integration harness for backend tests.
 *
 * Boots the real AppModule with global guard order (JWT -> Roles ->
 * Permissions -> CSRF), validation pipe and cookie parser, seeds the five
 * built-in roles + one test user per role into a disposable PostgreSQL
 * database, and exposes login/API helpers.
 *
 * Usage (in a *.integration.spec.ts):
 *   const TEST_DB = process.env.TEST_DATABASE_URL;
 *   const suite = TEST_DB ? describe : describe.skip;
 *   harness = await createIntegrationHarness(TEST_DB!);
 *   const admin = await harness.loginAs("admin");
 *   const res = await harness.call("/api/users", {}, admin.cookie);
 */
import { Test, TestingModule } from "@nestjs/testing";
import { ValidationPipe } from "@nestjs/common";
import * as bcrypt from "bcrypt";
import { PrismaClient } from "@prisma/client";

export const HARNESS_PASSWORD = "Test1234";
export const HARNESS_EMAIL_SUFFIX = "@harness.test";

export type HarnessRole = "admin" | "trader" | "analyst" | "risk_approver" | "viewer";

export interface HarnessUserFixture {
  email: string;
  loginId: string;
  role: HarnessRole;
  permissions: string[];
  level: number;
}

const BASE_PERMISSIONS = ["strategies:read", "templates:read", "library:read", "compiler:read", "knowledge:read"];

export const HARNESS_USERS: HarnessUserFixture[] = [
  {
    email: `admin${HARNESS_EMAIL_SUFFIX}`,
    loginId: `h-admin${HARNESS_EMAIL_SUFFIX}`,
    role: "admin",
    level: 100,
    permissions: [
      ...BASE_PERMISSIONS,
      "strategies:write",
      "strategies:delete",
      "strategies:deploy",
      "templates:write",
      "library:write",
      "adjustments:read",
      "adjustments:write",
      "compiler:write",
      "knowledge:write",
      "users:read",
      "users:write",
      "roles:read",
      "roles:write",
      "settings:read",
      "settings:write",
      "audit:read",
    ],
  },
  {
    email: `trader${HARNESS_EMAIL_SUFFIX}`,
    loginId: `h-trader${HARNESS_EMAIL_SUFFIX}`,
    role: "trader",
    level: 60,
    permissions: [...BASE_PERMISSIONS, "strategies:write", "strategies:deploy", "adjustments:read", "adjustments:write", "compiler:write", "knowledge:write", "settings:read"],
  },
  {
    email: `analyst${HARNESS_EMAIL_SUFFIX}`,
    loginId: `h-analyst${HARNESS_EMAIL_SUFFIX}`,
    role: "analyst",
    level: 30,
    permissions: [...BASE_PERMISSIONS, "strategies:write", "adjustments:read", "compiler:write"],
  },
  {
    email: `risk_approver${HARNESS_EMAIL_SUFFIX}`,
    loginId: `h-risk-approver${HARNESS_EMAIL_SUFFIX}`,
    role: "risk_approver",
    level: 80,
    permissions: [...BASE_PERMISSIONS, "settings:read", "audit:read"],
  },
  {
    email: `viewer${HARNESS_EMAIL_SUFFIX}`,
    loginId: `h-viewer${HARNESS_EMAIL_SUFFIX}`,
    role: "viewer",
    level: 0,
    permissions: [...BASE_PERMISSIONS],
  },
];

export interface HarnessLoginResult {
  status: number;
  body: any;
  cookie: string;
  setCookies: string[];
}

export interface IntegrationHarness {
  baseUrl: string;
  prisma: PrismaClient;
  app: any;
  get: <T = any>(token: any) => T;
  login: (loginId: string) => Promise<HarnessLoginResult>;
  loginAs: (role: HarnessRole) => Promise<HarnessLoginResult>;
  call: (path: string, options?: RequestInit, cookie?: string) => Promise<Response>;
  close: () => Promise<void>;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function createIntegrationHarness(testDatabaseUrl: string): Promise<IntegrationHarness> {
  if (!testDatabaseUrl) throw new Error("createIntegrationHarness requires TEST_DATABASE_URL");
  // Must be set before AppModule is imported dynamically.
  process.env.JWT_SECRET = process.env.JWT_SECRET || "harness-integration-test-secret";
  process.env.DATABASE_URL = testDatabaseUrl;
  process.env.ALLOW_REGISTRATION = process.env.ALLOW_REGISTRATION || "false";
  process.env.COOKIE_SECURE = "false";
  process.env.CORS_ORIGINS = "http://localhost:8030,http://127.0.0.1:8030";
  process.env.VITEST = process.env.VITEST || "true";
  process.env.STRATEGY_TESTING_AUTO_REGRESSION = "false";
  // Contract/integration suites issue many requests from 127.0.0.1; keep the
  // production 60/min default out of the way while preserving rate-limit unit tests.
  process.env.API_THROTTLE_LIMIT = process.env.API_THROTTLE_LIMIT || "10000";
  process.env.WEBHOOK_THROTTLE_LIMIT = process.env.WEBHOOK_THROTTLE_LIMIT || "10000";

  const prisma = new PrismaClient({ datasources: { db: { url: testDatabaseUrl } } });

  // Return the disposable DB to a clean state for harness files.
  await prisma.strategy.deleteMany({ where: { name: { startsWith: "HARNESS " } } }).catch(() => {});
  await prisma.user.deleteMany({ where: { email: { endsWith: HARNESS_EMAIL_SUFFIX } } }).catch(() => {});

  for (const fixture of HARNESS_USERS) {
    await prisma.role.upsert({
      where: { name: fixture.role },
      update: {
        displayName: fixture.role,
        level: fixture.level,
        permissions: fixture.permissions,
        isSystem: true,
      },
      create: {
        name: fixture.role,
        displayName: fixture.role,
        level: fixture.level,
        permissions: fixture.permissions,
        isSystem: true,
      },
    });
  }

  const passwordHash = await bcrypt.hash(HARNESS_PASSWORD, 10);
  for (const fixture of HARNESS_USERS) {
    await prisma.user.create({
      data: {
        email: fixture.email,
        name: `Harness ${fixture.role}`,
        password: passwordHash,
        role: fixture.role,
        desk: "Harness",
        username: fixture.loginId,
        isActive: true,
        tokenVersion: 0,
      },
    });
  }

  const { AppModule } = await import("../../app.module");
  const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ rawBody: true });
  app.setGlobalPrefix("api");
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
  const { parseCookies } = await import("../../common/auth/auth-cookies");
  app.use((req: any, _res: any, next: () => void) => {
    req.cookies = parseCookies(req.headers?.cookie);
    next();
  });
  await app.listen(0, "127.0.0.1");
  const address = app.getHttpServer().address();
  const port = typeof address === "object" && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  const login = async (loginId: string): Promise<HarnessLoginResult> => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8030" },
      body: JSON.stringify({ loginId, password: HARNESS_PASSWORD }),
    });
    const body = await res.json().catch(() => ({}));
    const setCookies: string[] = (res.headers as any).getSetCookie?.() || [];
    const raw = setCookies.length > 0 ? setCookies.join(";") : res.headers.get("set-cookie") || "";
    const cookie = ["osf_token", "osf_refresh"]
      .map((name) => {
        const match = raw.match(new RegExp(`(?:^|[;,])\\s*${name}=([^;]+)`));
        return match ? `${name}=${match[1]}` : null;
      })
      .filter(Boolean)
      .join("; ");
    return { status: res.status, body, cookie, setCookies };
  };

  const loginAs = async (role: HarnessRole): Promise<HarnessLoginResult> => {
    const fixture = HARNESS_USERS.find((user) => user.role === role);
    if (!fixture) throw new Error(`Unknown harness role ${role}`);
    return login(fixture.loginId);
  };

  const call = (path: string, options: RequestInit = {}, cookie?: string) =>
    fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:8030",
        ...(cookie ? { cookie } : {}),
        ...(options.headers as Record<string, string>),
      },
    });

  return {
    baseUrl,
    prisma,
    app,
    get: <T = any>(token: any) => app.get(token) as T,
    login,
    loginAs,
    call,
    async close() {
      await sleep(25);
      await app.close().catch(() => undefined);
      await prisma.strategy.deleteMany({ where: { name: { startsWith: "HARNESS " } } }).catch(() => {});
      await prisma.user.deleteMany({ where: { email: { endsWith: HARNESS_EMAIL_SUFFIX } } }).catch(() => {});
      await prisma.$disconnect().catch(() => undefined);
    },
  };
}
