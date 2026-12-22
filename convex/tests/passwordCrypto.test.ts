import { describe, expect, test } from "vitest";
import { Scrypt } from "lucia";
import { hashPasswordSecret, verifyPasswordSecret } from "../auth";

describe("passwordCrypto", () => {
  test("hashes and verifies password with PBKDF2-SHA256", async () => {
    const hash = await hashPasswordSecret("TajneHaslo123!");
    expect(hash.startsWith("pbkdf2_sha256$100000$")).toBe(true);
    await expect(verifyPasswordSecret("TajneHaslo123!", hash)).resolves.toBe(
      true,
    );
    await expect(verifyPasswordSecret("ZleHaslo123!", hash)).resolves.toBe(
      false,
    );
  });

  test("rejects malformed PBKDF2 hashes safely", async () => {
    await expect(
      verifyPasswordSecret("TajneHaslo123!", "pbkdf2_sha256$bad$hash"),
    ).resolves.toBe(false);
    await expect(
      verifyPasswordSecret("TajneHaslo123!", "pbkdf2_sha256$0$aa$bb"),
    ).resolves.toBe(false);
    await expect(
      verifyPasswordSecret("TajneHaslo123!", "pbkdf2_sha256$100000$zz$bb"),
    ).resolves.toBe(false);
  });

  test("verifies legacy Lucia Scrypt hashes for backward compatibility", async () => {
    const legacyHash = await new Scrypt().hash("LegacyHaslo123!");
    await expect(
      verifyPasswordSecret("LegacyHaslo123!", legacyHash),
    ).resolves.toBe(true);
    await expect(
      verifyPasswordSecret("InneHaslo123!", legacyHash),
    ).resolves.toBe(false);
  });
});
