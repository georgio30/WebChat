import { createServer } from 'http';
import config from './config';
import { createApp } from './app';
import { initializeSocket } from './socket';

const server = createServer(createApp());

initializeSocket(server);

server.listen(config.port, () => {
  console.log(`Server is running on http://localhost:${config.port}`);
});
