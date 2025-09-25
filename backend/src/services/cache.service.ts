import { createClient } from 'redis';
import { config } from '@/config';

const client = createClient({
  socket: { host: config.redis.host, port: config.redis.port },
  password: config.redis.password,
});

let isConnected = false;

export async function getRedis() {
  if (!isConnected) {
    client.on('error', (err) => console.error('Redis error', err));
    await client.connect();
    isConnected = true;
  }
  return client;
}


