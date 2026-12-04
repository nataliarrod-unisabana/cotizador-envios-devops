const client = require('prom-client');

// Registro propio para no compartir estado entre pruebas.
const register = new client.Registry();
register.setDefaultLabels({ app: 'cotizador-envios' });

// CPU, memoria, event loop y GC del proceso Node.js.
client.collectDefaultMetrics({ register });

// Tráfico, errores y latencia por ruta: las tres señales de los SLO del servicio.
const httpRequests = new client.Counter({
  name: 'http_requests_total',
  help: 'Solicitudes HTTP atendidas',
  labelNames: ['method', 'route', 'status'],
  registers: [register],
});

const httpDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duración de las solicitudes HTTP en segundos',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
  registers: [register],
});

const quotesTotal = new client.Counter({
  name: 'cotizaciones_total',
  help: 'Cotizaciones de envío calculadas',
  registers: [register],
});

function metricsMiddleware(req, res, next) {
  const end = httpDuration.startTimer();
  res.on('finish', () => {
    // La ruta declarada (/quotes) y no la URL, para no crear una serie por cada URL distinta.
    const route = req.route ? req.route.path : 'no_encontrada';
    const labels = { method: req.method, route, status: String(res.statusCode) };
    httpRequests.inc(labels);
    end(labels);
  });
  next();
}

module.exports = { register, metricsMiddleware, quotesTotal };
