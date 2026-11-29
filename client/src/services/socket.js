// Owner: Member 4 (Real-Time Developer)
import { io } from 'socket.io-client';

// In dev the Vite proxy forwards /socket.io to the server (URL = undefined -> same origin).
const URL = import.meta.env.VITE_API_URL || undefined;

export function createSocket(token) {
  return io(URL, {
    auth: { token }, // verified by the server when the connection opens
    transports: ['websocket', 'polling'],
    reconnectionDelayMax: 5000,
  });
}
