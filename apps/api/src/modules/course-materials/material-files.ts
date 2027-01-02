import { NotFoundException } from '@nestjs/common';

import type { PrismaService } from '../../database/prisma.service.js';
import { courseMaterialSelect } from './course-material.selects.js';

export type UploadedMaterialFile = { objectKey: string; fileName: string; mimeType: string; sizeBytes: number };

/** Where the file of a material is and what the scan said about it. */
export async function materialStorageReference(prisma: PrismaService, materialId: string, organizationId: string) {
  const material = await prisma.courseMaterial.findFirst({
    where: { id: materialId, organizationId, deletedAt: null },
    select: { id: true, organizationId: true, kind: true, fileUrl: true, fileName: true, objectKey: true, quarantineKey: true, scanStatus: true, scanExpiresAt: true, status: true },
  });
  if (!material) throw new NotFoundException('Course material not found');
  return material;
}

/** A new upload waits in quarantine until it is scanned. */
export async function attachFile(prisma: PrismaService, materialId: string, organizationId: string, file: UploadedMaterialFile) {
  await materialStorageReference(prisma, materialId, organizationId);
  return prisma.courseMaterial.update({
    where: { id: materialId, organizationId },
    data: {
      quarantineKey: file.objectKey,
      objectKey: null,
      fileName: file.fileName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      kind: 'file',
      fileUrl: null,
      scanStatus: 'pending',
      scanReason: null,
      scanExpiresAt: new Date(Date.now() + 15 * 60_000),
      scannedAt: null,
    },
    select: courseMaterialSelect,
  });
}

/** Forgets the file of a material and records who removed which objects. */
export async function clearFile(prisma: PrismaService, materialId: string, organizationId: string, actorId: string) {
  const material = await materialStorageReference(prisma, materialId, organizationId);
  return prisma.$transaction(async (transaction) => {
    const updated = await transaction.courseMaterial.update({
      where: { id: materialId, organizationId },
      data: { objectKey: null, quarantineKey: null, fileName: null, mimeType: null, sizeBytes: null, scanStatus: null, scanReason: null, scanExpiresAt: null, scannedAt: null },
      select: courseMaterialSelect,
    });
    await transaction.materialFileDeletionAudit.create({
      data: {
        organizationId,
        materialId,
        actorId,
        objectKeys: [material.objectKey, material.quarantineKey].filter((key): key is string => Boolean(key)),
        result: material.objectKey || material.quarantineKey ? 'deleted' : 'already_absent',
      },
    });
    return updated;
  });
}
