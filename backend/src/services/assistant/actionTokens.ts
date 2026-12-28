import crypto from "node:crypto";
import jwt from "jsonwebtoken";

const PURPOSE = "assistant-action";
export const ACTION_TTL_SECONDS = 300;

export function createActionTokens(secret, { now = () => Date.now() } = {}) {
  const used = new Map();
  const sweep = () => {
    for (const [k, exp] of used) if (exp < now()) used.delete(k);
  };

  return {
    sign({ sub, role, tool, args, card }) {
      const jti = crypto.randomUUID();
      const exp = Math.floor(now() / 1000) + ACTION_TTL_SECONDS;
      const token = jwt.sign(
        { purpose: PURPOSE, sub, role, tool, args, card, jti, exp },
        secret,
      );
      return { token, expiresAt: exp * 1000 };
    },

    verify(token) {
      const p: any = jwt.verify(token, secret, {
        clockTimestamp: Math.floor(now() / 1000),
      });
      if (p.purpose !== PURPOSE) throw new Error("wrong token purpose");
      return p;
    },

    consume(payload) {
      sweep();
      if (used.has(payload.jti)) return false;
      used.set(payload.jti, payload.exp * 1000 + 60_000);
      return true;
    },
  };
}
