import { api } from '../../server/worker.js';

export function onRequest({ request, env }) {
  return api(request, env);
}
