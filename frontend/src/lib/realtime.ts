import { io, type Socket } from "socket.io-client";
import { api } from "./api";

type RepairRealtimePayload = {
  repairId: string;
  jobNo: string;
  outletId: string;
  action?: string;
};

export type DataChangeEvent = {
  module: string;
  action: string;
  changedAt: string;
};

type RepairHandler = (event: RepairRealtimePayload) => void;
type DataHandler = (event: DataChangeEvent) => void;

let socket: Socket | null = null;
let hasConnected = false;
const repairHandlers = new Set<RepairHandler>();
const dataHandlers = new Set<DataHandler>();
const reconnectHandlers = new Set<() => void>();

const getSocket = () => {
  if (socket) return socket;
  const token = api.getSession()?.accessToken;
  if (!token) return null;

  const apiOrigin = api.baseUrl.replace(/\/api\/v1\/?$/, "");
  if (!apiOrigin) return null;

  socket = io(apiOrigin, {
    path: "/api/v1/socket.io",
    withCredentials: true,
    auth: (callback) => callback({ token: api.getSession()?.accessToken }),
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 500,
    reconnectionDelayMax: 5000,
  });

  socket.on("repair:job-created", (event: RepairRealtimePayload) => {
    for (const handler of repairHandlers) handler(event);
  });
  socket.on("repair:job-changed", (event: RepairRealtimePayload) => {
    for (const handler of repairHandlers) handler(event);
  });
  socket.on("repair:job-updated", (event: RepairRealtimePayload) => {
    for (const handler of repairHandlers) handler(event);
  });
  socket.on("data:changed", (event: DataChangeEvent) => {
    for (const handler of dataHandlers) handler(event);
  });
  socket.on("connect", () => {
    if (hasConnected) {
      for (const handler of reconnectHandlers) handler();
    }
    hasConnected = true;
  });

  return socket;
};

const releaseSocketIfUnused = () => {
  if (repairHandlers.size || dataHandlers.size || reconnectHandlers.size) return;
  socket?.disconnect();
  socket = null;
  hasConnected = false;
};

export const subscribeRepairRealtime = (handler: RepairHandler) => {
  repairHandlers.add(handler);
  getSocket();
  return () => {
    repairHandlers.delete(handler);
    releaseSocketIfUnused();
  };
};

export const subscribeDataRealtime = (
  handler: DataHandler,
  onReconnect?: () => void,
) => {
  dataHandlers.add(handler);
  if (onReconnect) reconnectHandlers.add(onReconnect);
  getSocket();
  return () => {
    dataHandlers.delete(handler);
    if (onReconnect) reconnectHandlers.delete(onReconnect);
    releaseSocketIfUnused();
  };
};
