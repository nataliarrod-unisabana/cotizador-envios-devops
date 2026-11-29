const express = require('express');
const { quote, validate } = require('./quote');

const app = express();
// No revelar que el servicio usa Express (hallazgo de SonarQube)
app.disable('x-powered-by');
app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.post('/quotes', (req, res) => {
  const errors = validate(req.body || {});
  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }
  return res.json(quote(req.body));
});

module.exports = app;
