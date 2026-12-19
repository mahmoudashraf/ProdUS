// A private Docker network connects only the public-repository worker to this proxy.
// Git still authenticates GitHub's TLS certificate; the proxy cannot select another destination.
const http = require('node:http');
const net = require('node:net');

const server = http.createServer((_, response) => response.writeHead(403).end());
server.on('connect', (request, client, head) => {
  if (request.url !== 'github.com:443' || head.length !== 0) return client.destroy();
  const remote = net.connect({ host: 'github.com', family: 4, port: 443 }, () => {
    client.write('HTTP/1.1 200 Connection established\r\n\r\n');
    client.pipe(remote).pipe(client);
  });
  const close = () => { client.destroy(); remote.destroy(); };
  for (const socket of [remote, client]) {
    socket.setTimeout(20000, close);
    socket.once('error', close);
    socket.once('close', close);
  }
});
server.maxConnections = 8;
server.listen(3144, '0.0.0.0');
