// Prueba de carga con k6 contra staging. Los SLO son la condición de paso:
// p95 < 500 ms y errores < 0,5 %. Si no se cumplen, k6 sale con error y Jenkins se detiene.
import http from 'k6/http';
import { check } from 'k6';

export const options = {
  vus: 20,
  duration: '1m',
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.005'],
  },
};

const BASE_URL = __ENV.BASE_URL;

export default function () {
  const body = JSON.stringify({ originZip: '110111', destinationZip: '050001', weightKg: 2 });
  const res = http.post(`${BASE_URL}/quotes`, body, { headers: { 'Content-Type': 'application/json' } });
  check(res, { 'status 200': (r) => r.status === 200 });
}
