/**
 * Defense-in-depth ownership verification.
 * Confirms that a database record explicitly belongs to the authenticated gym.
 * Throws an authorization error if the record belongs to another gym.
 */
export function assertGymOwnership<T extends { gymId: string }>(
  record: T | null | undefined,
  authenticatedGymId: string,
  entityName = "Record"
): T {
  if (!record) {
    throw new Error(`${entityName} not found.`);
  }

  if (record.gymId !== authenticatedGymId) {
    throw new Error(
      `Unauthorized: Cross-tenant access denied. ${entityName} belongs to another gym.`
    );
  }

  return record;
}

