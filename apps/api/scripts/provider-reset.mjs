// Clears the automatic disablement of the live research provider (set after a 401 or an
// exhausted quota). Run only after fixing the cause, e.g. new credentials or new credits:
//
//   npm run provider:reset -w @duewise/api
//
// The kill switch (OXYLABS_LIVE_ENABLED) and usage caps still apply afterwards.
import { existsSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';

if (existsSync('.env')) process.loadEnvFile('.env');

const prisma = new PrismaClient();
try {
  await prisma.providerState.upsert({
    where: { provider: 'oxylabs' },
    create: { provider: 'oxylabs', autoDisabled: false },
    update: { autoDisabled: false, disabledReason: null, disabledAt: null },
  });
  console.log('Live provider re-enabled (automatic disablement cleared).');
} finally {
  await prisma.$disconnect();
}
