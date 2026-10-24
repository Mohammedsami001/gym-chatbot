import crypto from "node:crypto";

const SCRYPT_PREFIX = "scrypt";
const KEY_LEN = 64;
const COST = 16384;
const BLOCK_SIZE = 8;
const PARALLELISM = 1;

/**
 * Hashes a plaintext password using standard scrypt with a unique random salt.
 * Stored format: scrypt:salt_hex:derived_key_hex
 */
export async function hashPassword(password: string): Promise<string> {
  if (!password || password.length < 8) {
    throw new Error("Password must be at least 8 characters long.");
  }

  const salt = crypto.randomBytes(16).toString("hex");

  return new Promise((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      KEY_LEN,
      { N: COST, r: BLOCK_SIZE, p: PARALLELISM },
      (err, derivedKey) => {
        if (err) return reject(err);
        resolve(`${SCRYPT_PREFIX}:${salt}:${derivedKey.toString("hex")}`);
      }
    );
  });
}

/**
 * Verifies a plaintext password against a stored scrypt hash using constant-time comparison.
 */
export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  if (!password || !storedHash) {
    return false;
  }

  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== SCRYPT_PREFIX) {
    return false;
  }

  const [, salt, originalKeyHex] = parts;
  const originalKeyBuffer = Buffer.from(originalKeyHex, "hex");

  return new Promise((resolve) => {
    crypto.scrypt(
      password,
      salt,
      KEY_LEN,
      { N: COST, r: BLOCK_SIZE, p: PARALLELISM },
      (err, derivedKey) => {
        if (err) return resolve(false);
        try {
          // Constant-time comparison to prevent timing attacks
          const isMatch = crypto.timingSafeEqual(derivedKey, originalKeyBuffer);
          resolve(isMatch);
        } catch {
          resolve(false);
        }
      }
    );
  });
}
