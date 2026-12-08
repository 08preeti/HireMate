import jwt from "jsonwebtoken";
import { Server } from "socket.io";
import { env } from "../config/env.js";
import { ROLES } from "../constants/roles.js";
import { resolveIdentity } from "../middleware/authenticate.js";
import { assertCanFollow } from "./locationService.js";
import { setTrackingEmitter, trackingRoom } from "./trackingHub.js";

const MAX_FOLLOWED_PER_SOCKET = 5;

export function attachTrackingSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: { origin: env.corsOrigins },
    maxHttpBufferSize: 2_000,
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (typeof token !== "string" || !token)
        return next(new Error("unauthorized"));
      const identity = await resolveIdentity(token);
      if (!identity || identity.auth.role !== ROLES.EMPLOYER)
        return next(new Error("unauthorized"));
      socket.data.auth = identity.auth;
      socket.data.token = token;
      socket.data.exp = jwt.decode(token)?.exp ?? 0;
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const followed = new Set();

    const msLeft = socket.data.exp * 1000 - Date.now();
    const expiry = setTimeout(
      () => socket.disconnect(true),
      Math.max(1_000, msLeft),
    );
    expiry.unref();
    socket.on("disconnect", () => clearTimeout(expiry));

    socket.on("tracking:follow", async (payload, ack) => {
      const reply = typeof ack === "function" ? ack : () => {};
      try {
        const applicationId =
          typeof payload?.applicationId === "string"
            ? payload.applicationId
            : "";
        if (
          !followed.has(applicationId) &&
          followed.size >= MAX_FOLLOWED_PER_SOCKET
        )
          return reply({ ok: false, code: "TOO_MANY" });
        // Re-check the account: a socket opened before a suspension must stop working too.
        try {
          await resolveIdentity(socket.data.token);
        } catch (err) {
          reply({ ok: false, code: err?.extra?.code || "UNAUTHORIZED" });
          return socket.disconnect(true);
        }
        await assertCanFollow(socket.data.auth, applicationId);
        await socket.join(trackingRoom(applicationId));
        followed.add(applicationId);
        reply({ ok: true });
      } catch (err) {
        reply({
          ok: false,
          code:
            err?.extra?.code || (err?.status === 403 ? "FORBIDDEN" : "FAILED"),
        });
      }
    });

    socket.on("tracking:unfollow", (payload) => {
      const applicationId =
        typeof payload?.applicationId === "string" ? payload.applicationId : "";
      if (!followed.delete(applicationId)) return;
      socket.leave(trackingRoom(applicationId));
    });
  });

  setTrackingEmitter((room, event, payload) =>
    io.to(room).emit(event, payload),
  );
  return io;
}
