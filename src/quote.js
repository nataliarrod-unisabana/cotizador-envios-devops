// Lógica de cotización: costo y días estimados según peso y distancia entre zonas.
// La zona es el primer dígito del código postal (simplificación para el proyecto).

const BASE_COST = 5000; // COP
const COST_PER_KG = 1200;
const COST_PER_ZONE = 2500;
const MAX_WEIGHT_KG = 30;

function zoneOf(zip) {
  return Number(String(zip)[0]);
}

function validate({ originZip, destinationZip, weightKg }) {
  const errors = [];
  const zipPattern = /^\d{6}$/;
  if (!zipPattern.test(String(originZip ?? ''))) errors.push('originZip debe tener 6 dígitos');
  if (!zipPattern.test(String(destinationZip ?? ''))) errors.push('destinationZip debe tener 6 dígitos');
  if (typeof weightKg !== 'number' || weightKg <= 0) errors.push('weightKg debe ser un número mayor que 0');
  else if (weightKg > MAX_WEIGHT_KG) errors.push(`weightKg no puede superar ${MAX_WEIGHT_KG} kg`);
  return errors;
}

function quote({ originZip, destinationZip, weightKg }) {
  const distance = Math.abs(zoneOf(originZip) - zoneOf(destinationZip));
  const cost = BASE_COST + Math.ceil(weightKg) * COST_PER_KG + distance * COST_PER_ZONE;
  const estimatedDays = 1 + distance;
  return { cost, currency: 'COP', estimatedDays };
}

module.exports = { quote, validate, MAX_WEIGHT_KG };
