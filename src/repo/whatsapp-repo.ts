import { prisma } from "@/lib/prisma";

/**
 * Looks up a WhatsApp Cloud API integration by its Meta phone_number_id
 * along with its parent Gym tenant.
 */
export async function findWhatsAppIntegrationByPhoneNumberId(phoneNumberId: string) {
  return prisma.whatsAppIntegration.findUnique({
    where: { phoneNumberId },
    include: { gym: true },
  });
}

