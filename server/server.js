const http = require('node:http');

const port = Number(process.env.PORT || 3000);

const server = http.createServer((request, response) => {
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify({
    name: 'PrivacyShield starter server',
    status: 'ok',
    message: 'API integration can be added here without exposing credentials in the extension.'
  }));
});

server.listen(port, () => {
  console.log(`PrivacyShield server listening on http://localhost:${port}`);
});
