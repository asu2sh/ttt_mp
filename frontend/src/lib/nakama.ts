import { Client, type Session, type MatchmakerMatched, type Socket } from "@heroiclabs/nakama-js";

const host = import.meta.env.VITE_NAKAMA_HOST ?? "127.0.0.1";
const port = import.meta.env.VITE_NAKAMA_PORT ?? "7350";
const ssl = (import.meta.env.VITE_NAKAMA_SSL ?? "false") === "true";
const serverKey = import.meta.env.VITE_NAKAMA_SERVER_KEY ?? "dev_server_key_change_me";

export type NakamaConn = {
  client: Client;
  socket: Socket;
  session: Session;
};

export function createClient() {
  return new Client(serverKey, host, port, ssl);
}

export async function loginDevice(client: Client, deviceId: string, username?: string) {
  const s = await client.authenticateDevice(deviceId, true, username ?? "");
  return s;
}

export async function connectSocket(client: Client, session: Session) {
  const socket = client.createSocket(ssl, false);
  await socket.connect(session, true);
  return socket;
}

export function randomDeviceId() {
  const existing = localStorage.getItem("ttt_device_id");
  if (existing) return existing;
  const id = crypto.randomUUID();
  localStorage.setItem("ttt_device_id", id);
  return id;
}

export function onMatched(socket: Socket, handler: (matched: MatchmakerMatched) => void) {
  socket.onmatchmakermatched = handler;
}

