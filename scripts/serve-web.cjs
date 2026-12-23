// Serve the web app locally: http://127.0.0.1:5173/ (PORT overrides the port).
const path = require('node:path');
const { startStaticServer } = require('./lib/static-server.cjs');

startStaticServer(path.resolve(__dirname, '../src'), { port: Number(process.env.PORT || 5173) })
  .then(({ url }) => console.log(`Acorde Composer: ${url}/`))
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
