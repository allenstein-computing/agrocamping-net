// Thin launcher for the agrocamping.net MVP server.
// Usage:  node tools/serve.mjs                 -> http://127.0.0.1:8787
//         PORT=9000 node tools/serve.mjs       -> custom port
//         HOST=0.0.0.0 node tools/serve.mjs    -> expose on all interfaces (default: loopback)
import { createServer } from "../web/server.mjs";

const rawPort = process.env.PORT || "8787";
const port = Number(rawPort);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`Nieprawidłowy PORT: ${rawPort}`);
  process.exit(2);
}

const server = createServer({ port, host: process.env.HOST });

server.on("error", (err) => {
  console.error(`Serwer nie wystartował: ${err.message}`);
  process.exit(1);
});

server.on("listening", () => {
  const addr = server.address();
  const shown = addr.address.includes(":") ? `[${addr.address}]` : addr.address;
  const reachable = addr.address === "0.0.0.0" || addr.address === "::" ? "127.0.0.1" : shown;
  console.log(`agrocamping.net serwer działa na http://${reachable}:${addr.port}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref(); // never hang on lingering sockets
  });
}