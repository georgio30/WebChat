import { io } from "socket.io-client";
import { API_URL } from "../config";
import { endSession, onSessionEnd, refreshSession } from "./session";

// Give up re-authenticating after this many tries in a row
const MAX_REAUTH_ATTEMPTS = 3;

// One shared connection. Opened by the chat page, closed on logout.
// The handshake carries the httpOnly access cookie.
export const socket = io(API_URL, {
  autoConnect: false,
  withCredentials: true,
});

// Whether the chat page wants the socket open right now
let wanted = false;
let reauthAttempts = 0;

export function connectSocket() {
  wanted = true;
  socket.connect();
}

export function disconnectSocket() {
  wanted = false;
  socket.disconnect();
}

// The access token expired (server rejected or closed us): refresh it and reconnect
async function reauthenticate() {
  if (!wanted || reauthAttempts >= MAX_REAUTH_ATTEMPTS) {
    return;
  }

  reauthAttempts += 1;
  const result = await refreshSession();

  if (result === "ended") {
    endSession("expired");
  } else if (wanted) {
    // On "failed" (server unreachable), wait a moment before trying again
    setTimeout(() => wanted && socket.connect(), result === "ok" ? 0 : 5000);
  }
}

socket.on("connect", () => {
  reauthAttempts = 0;
});

socket.on("connect_error", (error) => {
  if (error.message === "unauthorized") {
    reauthenticate();
  }
});

// The server closes the socket when the access token expires
socket.on("disconnect", (reason) => {
  if (reason === "io server disconnect") {
    reauthenticate();
  }
});

onSessionEnd(disconnectSocket);
