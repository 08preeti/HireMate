import { hash, verify } from "@node-rs/argon2";
import bcrypt from "bcryptjs";

// Argon2id is the library default.
export const hashPassword = (plain: string) => hash(plain);

export const isLegacyHash = (stored: string) => stored.startsWith("$2");

export const verifyPassword = (plain: string, stored: string) =>
  isLegacyHash(stored) ? bcrypt.compare(plain, stored) : verify(stored, plain);
