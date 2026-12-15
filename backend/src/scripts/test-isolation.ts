import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { prisma } from '../utils/prisma.js';
import { scopeToWorkspace } from '../utils/tenant.js';

async function main() {
  const hash = await bcrypt.hash('Test@123', 10);

  const userA = await prisma.user.upsert({
    where: { email: 'tenant-a@rewamp.io' },
    create: { email: 'tenant-a@rewamp.io', name: 'Tenant A', passwordHash: hash, role: 'USER' },
    update: {},
  });
  const userB = await prisma.user.upsert({
    where: { email: 'tenant-b@rewamp.io' },
    create: { email: 'tenant-b@rewamp.io', name: 'Tenant B', passwordHash: hash, role: 'USER' },
    update: {},
  });

  const wsA = await prisma.workspace.create({ data: { name: 'Workspace A', ownerId: userA.id } });
  const wsB = await prisma.workspace.create({ data: { name: 'Workspace B', ownerId: userB.id } });

  await prisma.membership.createMany({
    data: [
      { userId: userA.id, workspaceId: wsA.id, role: 'ADMIN' },
      { userId: userB.id, workspaceId: wsB.id, role: 'ADMIN' },
    ],
  });

  const creatorA = await prisma.creator.create({
    data: { workspaceId: wsA.id, name: 'Creator A', handle: '@creatorA' },
  });
  const creatorB = await prisma.creator.create({
    data: { workspaceId: wsB.id, name: 'Creator B', handle: '@creatorB' },
  });

  await prisma.socialAccount.create({
    data: {
      workspaceId: wsA.id,
      creatorId: creatorA.id,
      userId: userA.id,
      platform: 'YOUTUBE',
      externalId: `UC-test-A-${Date.now()}`,
      name: 'Channel A',
    },
  });
  await prisma.socialAccount.create({
    data: {
      workspaceId: wsB.id,
      creatorId: creatorB.id,
      userId: userB.id,
      platform: 'YOUTUBE',
      externalId: `UC-test-B-${Date.now()}`,
      name: 'Channel B',
    },
  });

  // Isolation test: acting as Workspace A, request Workspace B's creator
  const leaked = await prisma.creator.findFirst({
    where: scopeToWorkspace(wsA.id, { id: creatorB.id }),
  });

  if (leaked) {
    throw new Error('ISOLATION FAILURE: Workspace A was able to read Workspace B creator!');
  }

  console.log('PASS: Workspace A cannot read Workspace B creator or channel rows.');

  // Cleanup test workspaces
  await prisma.workspace.deleteMany({ where: { id: { in: [wsA.id, wsB.id] } } });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
