import { prisma } from './prisma'

export const LISTED_PROVIDER = { removedAt: null } as const

export async function isListedProvider(id: string): Promise<boolean> {
  if (typeof id !== 'string' || !id) return false
  const provider = await prisma.provider.findUnique({
    where: { id, ...LISTED_PROVIDER },
    select: { id: true },
  })
  return provider !== null
}
