const app = require('./app');

// Cloud Run inyecta PORT; 8080 por defecto, como en el repo de clase.
const port = process.env.PORT || 8080;

app.listen(port, () => {
  console.log(`cotizador-envios escuchando en el puerto ${port}`);
});
