import { Password } from "@convex-dev/auth/providers/Password";
import { convexAuth, modifyAccountCredentials } from "@convex-dev/auth/server";
import { Scrypt } from "lucia";
import { internal } from "./_generated/api";
import type { DataModel } from "./_generated/dataModel";
import type { Value } from "convex/values";

/**
 * Konfiguracja Convex Auth.
 *
 * Używamy Password providera z username (string) jako identyfikatorem konta.
 * Login użytkownika jest przechowywany w polu `email` w tabeli `users` —
 * to wymóg Password providera, który traktuje `email` jako external account id.
 * W UI to pole nazywane jest "Login".
 *
 * Publiczna rejestracja jest zablokowana. Konta tworzy wyłącznie admin
 * przez `createAccount` z `@convex-dev/auth/server` (patrz `convex/users.ts`).
 */
/**
 * Weryfikuje token Google reCAPTCHA w usłudze siteverify.
 * Rzuca błąd, jeśli brakuje konfiguracji, token jest pusty lub Google odrzuci weryfikację.
 */
export async function verifyRecaptchaToken(token: Value | undefined) {
  const secret = process.env.RECAPTCHA_SECRET_KEY;
  if (!secret) {
    throw new Error("Brak konfiguracji RECAPTCHA_SECRET_KEY na serwerze.");
  }
  if (typeof token !== "string" || token.trim().length === 0) {
    throw new Error("Potwierdź, że nie jesteś robotem (reCAPTCHA).");
  }

  const body = new URLSearchParams({
    secret,
    response: token,
  });

  const res = await fetch("https://www.google.com/recaptcha/api/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    throw new Error("Błąd połączenia z usługą reCAPTCHA.");
  }

  const data = (await res.json()) as { success?: boolean; score?: number };
  if (!data.success) {
    throw new Error("Weryfikacja reCAPTCHA nie powiodła się.");
  }
  if (typeof data.score === "number" && data.score < 0.5) {
    throw new Error("Weryfikacja reCAPTCHA nie przeszła oceny bezpieczeństwa.");
  }
}

const PBKDF2_PREFIX = "pbkdf2_sha256";
const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_KEY_BITS = 256;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePbkdf2Bits(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<Uint8Array> {
  const encoded = new TextEncoder().encode(password.normalize("NFKC"));
  const baseKey = await crypto.subtle.importKey(
    "raw",
    encoded,
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    baseKey,
    PBKDF2_KEY_BITS,
  );
  return new Uint8Array(bits);
}

/**
 * Hashuje hasło natywnym PBKDF2-SHA256 (`crypto.subtle`), żeby nie przekraczać
 * 1-sekundowego limitu czasu wykonania mutacji `auth:store` w Convexie.
 */
export async function hashPasswordSecret(password: string): Promise<string> {
  const salt = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(salt);
  const derived = await derivePbkdf2Bits(password, salt, PBKDF2_ITERATIONS);
  return `${PBKDF2_PREFIX}$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(derived)}`;
}

/**
 * Weryfikuje hasło względem hasha PBKDF2-SHA256 lub starszego hasha `Scrypt` z Lucia.
 */
export async function verifyPasswordSecret(
  password: string,
  hash: string,
): Promise<boolean> {
  if (hash.startsWith(`${PBKDF2_PREFIX}$`)) {
    const parts = hash.split("$");
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    if (!Number.isInteger(iterations) || iterations <= 0) return false;
    const salt = hexToBytes(parts[2]);
    const expected = hexToBytes(parts[3]);
    if (!salt || !expected) return false;
    const actual = await derivePbkdf2Bits(password, salt, iterations);
    return constantTimeEqual(actual, expected);
  }
  return await new Scrypt().verify(hash, password);
}

const basePassword = Password<DataModel>({
  profile(params: Record<string, Value | undefined>) {
    if (params.flow === "signUp") {
      throw new Error(
        "Publiczna rejestracja jest wyłączona. Skontaktuj się z administratorem.",
      );
    }
    const rawLogin = params.email;
    if (typeof rawLogin !== "string" || rawLogin.trim().length === 0) {
      throw new Error("Brak loginu");
    }
    const login = rawLogin.toLowerCase().trim();
    return { email: login };
  },
  validatePasswordRequirements(password: string) {
    if (typeof password !== "string" || password.length < 8) {
      throw new Error("Hasło musi mieć co najmniej 8 znaków.");
    }
  },
  crypto: {
    hashSecret: hashPasswordSecret,
    verifySecret: verifyPasswordSecret,
  },
});

const passwordWithRecaptcha: typeof basePassword = {
  ...basePassword,
  authorize: async (params, ctx) => {
    if (params.flow === "signIn") {
      await verifyRecaptchaToken(params.recaptchaToken);

      // Weryfikujemy starsze hashe Scrypt w Action (brak limitu 1s mutacji),
      // a po poprawnej weryfikacji migrujemy je na szybki PBKDF2-SHA256.
      if (
        typeof params.email === "string" &&
        typeof params.password === "string"
      ) {
        const login = params.email.toLowerCase().trim();
        const legacySecret: string | null = await ctx.runQuery(
          internal.users._getLegacyPasswordHash,
          { login },
        );
        if (legacySecret !== null) {
          const valid = await new Scrypt().verify(
            legacySecret,
            params.password,
          );
          if (!valid) {
            throw new Error("Invalid credentials");
          }
          await modifyAccountCredentials(ctx, {
            provider: "password",
            account: { id: login, secret: params.password },
          });
        }
      }
    }
    return await basePassword.authorize(params, ctx);
  },
};

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [passwordWithRecaptcha],
});
