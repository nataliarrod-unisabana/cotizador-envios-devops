const request = require('supertest');
const app = require('../src/app');

describe('API', () => {
  test('GET /health responde ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  test('no expone el header X-Powered-By', async () => {
    const res = await request(app).get('/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  test('POST /quotes devuelve la cotización', async () => {
    const res = await request(app)
      .post('/quotes')
      .send({ originZip: '110111', destinationZip: '050001', weightKg: 1 });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ cost: 8700, currency: 'COP', estimatedDays: 2 });
  });

  test('POST /quotes con datos inválidos responde 400', async () => {
    const res = await request(app).post('/quotes').send({ originZip: '1' });
    expect(res.status).toBe(400);
    expect(res.body.errors.length).toBeGreaterThan(0);
  });

  test('GET /metrics expone métricas en formato Prometheus', async () => {
    await request(app)
      .post('/quotes')
      .send({ originZip: '110111', destinationZip: '050001', weightKg: 1 });
    const res = await request(app).get('/metrics');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/plain/);
    expect(res.text).toMatch(/http_requests_total\{[^}]*route="\/quotes"[^}]*status="200"/);
    expect(res.text).toMatch(/cotizaciones_total\{app="cotizador-envios"\} [1-9]/);
    expect(res.text).toContain('process_cpu_seconds_total');
  });
});
