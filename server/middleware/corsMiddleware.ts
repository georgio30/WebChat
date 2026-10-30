
import cors, { type CorsOptions } from 'cors';
import config from '../config';

const corsOptions: CorsOptions = {
  origin: config.clientOrigin,
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type'],
  // Lets the browser send and receive the auth cookies
  credentials: true,
};

const corsMiddleware = cors(corsOptions);

export default corsMiddleware;
