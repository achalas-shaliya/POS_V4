import { prisma } from '../../config/database';
import { notFound } from '../../shared/middleware/errorHandler';

export const enqueuePrintJob = (input: {
  billType: 'POS' | 'REPAIR' | 'THIRD_PARTY';
  entityId: string;
  billNo: string;
  outletId: string;
  requestedById: string;
}) => prisma.printJob.create({ data: input });

export const listPrintJobs = (status: 'PENDING' | 'PRINTED' | 'CANCELLED' = 'PENDING') =>
  prisma.printJob.findMany({
    where: { status },
    include: {
      outlet: { select: { id: true, name: true } },
      requestedBy: { select: { id: true, fullName: true } },
      printedBy: { select: { id: true, fullName: true } },
    },
    orderBy: { createdAt: 'asc' },
  });

export const markPrintJobPrinted = async (id: string, printedById: string) => {
  const job = await prisma.printJob.findUnique({ where: { id } });
  if (!job) throw notFound('Print job');
  return prisma.printJob.update({
    where: { id },
    data: { status: 'PRINTED', printedAt: new Date(), printedById },
  });
};

export const cancelPrintJob = async (id: string) => {
  const job = await prisma.printJob.findUnique({ where: { id } });
  if (!job) throw notFound('Print job');
  if (job.status === 'PENDING') {
    return prisma.printJob.update({ where: { id }, data: { status: 'CANCELLED' } });
  }
  return job;
};
