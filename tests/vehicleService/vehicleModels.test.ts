import { describe, expect, it } from 'vitest';
import { matchModel, modelNameProblem, pickableModels, typedNotInList } from '../../src/lib/vehicleService/index.ts';

const models = [
  { id: 'a', name: 'Ather 450X', active: true },
  { id: 'b', name: 'ola S1', active: true },
  { id: 'c', name: 'Praise Pro', active: false },
];

describe('KAN-239: make / model list', () => {
  it('matches saved text ignoring case and outer spaces', () => {
    expect(matchModel(' ather 450x ', models)?.id).toBe('a');
    expect(matchModel('Ather', models)).toBeNull();
    expect(matchModel('', models)).toBeNull();
    expect(matchModel(null, models)).toBeNull();
  });
  it('offers active models by name, plus the vehicle own retired model', () => {
    expect(pickableModels(models).map((m) => m.id)).toEqual(['a', 'b']);
    expect(pickableModels(models, 'praise pro').map((m) => m.id)).toEqual(['a', 'b', 'c']);
  });
  it('refuses blank, too long and duplicate names (own row allowed)', () => {
    expect(modelNameProblem('  ', models)).toMatch(/Type/);
    expect(modelNameProblem('x'.repeat(121), models)).toMatch(/120/);
    expect(modelNameProblem('OLA s1', models)).toMatch(/already in the list/);
    expect(modelNameProblem('praise pro', models)).toMatch(/retired/);
    expect(modelNameProblem('Ola S1', models, 'b')).toBeNull();
    expect(modelNameProblem('TVS iQube', models)).toBeNull();
  });
  it('lists typed makes not in the list, one per spelling group, most used first', () => {
    expect(typedNotInList(['Ivoomi', 'Ivoomi', 'ivoomi ', 'Ather 450X', 'mg', null, ' '], models)).toEqual([
      { name: 'Ivoomi', vehicles: 3 },
      { name: 'mg', vehicles: 1 },
    ]);
  });
});
