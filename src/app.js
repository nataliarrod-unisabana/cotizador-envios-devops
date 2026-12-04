const express = require('express');
const { quote, validate } = require('./quote');
const { register, metricsMiddleware, quotesTotal } = require('./metrics');

const app = express();
// No revelar que el servicio usa Express (hallazgo de SonarQube)
app.disable('x-powered-by');
app.use(express.json());
app.use(metricsMiddleware);

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Endpoint que Prometheus consulta cada 15 s (ver k8s/base/servicemonitor.yaml).
app.get('/metrics', async (req, res) => {
  res.set('Content-Type', register.contentType);
  res.send(await register.metrics());
});

app.post('/quotes', (req, res) => {
  const errors = validate(req.body || {});
  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }
  quotesTotal.inc();
  return res.json(quote(req.body));
});

module.exports = app;
