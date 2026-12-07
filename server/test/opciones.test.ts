import { describe, expect, it } from 'vitest';
import { splitOptions } from '../src/routes/admin.js';

describe('opciones de producto', () => {
  it('una por línea, y la coma entre cifras no separa', () => {
    expect(splitOptions('Coca-Cola\nCola 0,0\nTónica')).toEqual(['Coca-Cola', 'Cola 0,0', 'Tónica']);
    expect(splitOptions('Normal, 0,0; Heineken 0,0')).toEqual(['Normal', '0,0', 'Heineken 0,0']);
    expect(splitOptions(['Cola 0,0', ' Limón ', 'Limón'])).toEqual(['Cola 0,0', 'Limón']);
  });
});
