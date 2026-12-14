import { PassThrough } from "node:stream";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Repository } from "./db.js";

type Viewer = { stream: PassThrough; authorized: () => boolean };
type Room = {
  owner: string;
  viewers: Set<Viewer>;
  revision: number;
  mcpUntil: number;
};

export function liveProjects() {
  const rooms = new Map<string, Room>();
  function broadcast(room: Room) {
    for (const viewer of room.viewers) {
      if (!viewer.authorized()) {
        room.viewers.delete(viewer);
        viewer.stream.end();
      }
    }
    const data = JSON.stringify({
      revision: room.revision,
      others: room.viewers.size - 1,
      mcpMs: Math.max(0, room.mcpUntil - Date.now()),
    });
    for (const { stream } of room.viewers) {
      if (!stream.write(`data: ${data}\n\n`)) stream.destroy();
    }
  }

  function activity(id: string, revision: number, mcp: boolean) {
    const room = rooms.get(id);
    if (!room) return;
    room.revision = Math.max(room.revision, revision);
    if (mcp) room.mcpUntil = Date.now() + 30000;
    broadcast(room);
  }

  function register(
    app: FastifyInstance,
    repo: Repository,
    session: (req: FastifyRequest) => { account_id: string } | undefined,
  ) {
    const lookup = repo.db.prepare(
      "SELECT revision FROM projects WHERE id=? AND owner_id=?",
    );
    app.get<{ Params: { id: string } }>(
      "/api/projects/:id/events",
      {
        exposeHeadRoute: false,
      },
      async (req, reply) => {
        const owner = session(req)?.account_id;
        if (!owner) return reply.code(401).send({ error: "unauthorized" });
        const { id } = req.params;
        const project = lookup.get(id, owner) as
          { revision: number } | undefined;
        if (!project) return reply.code(404).send({ error: "not-found" });

        const room: Room = rooms.get(id) ?? {
          owner,
          viewers: new Set(),
          revision: project.revision,
          mcpUntil: 0,
        };
        rooms.set(id, room);
        const stream = new PassThrough();
        const viewer = {
          stream,
          authorized: () => session(req)?.account_id === owner,
        };
        room.viewers.add(viewer);
        stream.once("close", () => {
          room.viewers.delete(viewer);
          if (!room.viewers.size) rooms.delete(id);
          else broadcast(room);
        });
        reply.raw.once("close", () => stream.destroy());
        broadcast(room);
        return reply
          .type("text/event-stream")
          .header("Cache-Control", "no-store, no-transform")
          .header("X-Accel-Buffering", "no")
          .send(stream);
      },
    );

    const heartbeat = setInterval(() => {
      for (const [id, room] of rooms) {
        const project = lookup.get(id, room.owner) as
          { revision: number } | undefined;
        if (!project) {
          for (const { stream } of room.viewers) stream.end();
          room.viewers.clear();
          rooms.delete(id);
          continue;
        }
        room.revision = project.revision;
        broadcast(room);
      }
    }, 15000);
    heartbeat.unref();
    app.addHook("preClose", async () => {
      clearInterval(heartbeat);
      for (const room of rooms.values())
        for (const { stream } of room.viewers) stream.end();
      rooms.clear();
    });
  }
  return { activity, register };
}
