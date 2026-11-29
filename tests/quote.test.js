const { quote, validate } = require('../src/quote');

describe('quote', () => {
  test('misma zona: costo base + peso, 1 día', () => {
    expect(quote({ originZip: '110111', destinationZip: '110221', weightKg: 2 }))
      .toEqual({ cost: 7400, currency: 'COP', estimatedDays: 1 });
  });

  test('suma costo y días por cada zona de distancia', () => {
    expect(quote({ originZip: '110111', destinationZip: '050001', weightKg: 1 }))
      .toEqual({ cost: 8700, currency: 'COP', estimatedDays: 2 });
  });

  test('redondea el peso hacia arriba', () => {
    expect(quote({ originZip: '110111', destinationZip: '110111', weightKg: 1.2 }).cost).toBe(7400);
  });
});

describe('validate', () => {
  test('acepta una solicitud válida', () => {
    expect(validate({ originZip: '110111', destinationZip: '760001', weightKg: 3 })).toEqual([]);
  });

  test('rechaza códigos postales y peso inválidos', () => {
    expect(validate({ originZip: '11', destinationZip: 'abc', weightKg: 0 })).toHaveLength(3);
  });

  test('rechaza peso mayor al máximo', () => {
    expect(validate({ originZip: '110111', destinationZip: '760001', weightKg: 31 })).toHaveLength(1);
  });
});
