import React from 'react';
import type { MaterialCheck as Check } from '../../lib/materials/index.ts';
import { formatQuantity } from '../../lib/materials/index.ts';
import type { PackModel } from '../../lib/production/index.ts';
import { modelLabel } from '../../lib/production/index.ts';
import { KindNotice } from '../vehicleService/ui.tsx';

/** What the batteries need against what is free: "need 800, 650 free, 150 short". */
export default function MaterialCheck({ check, models }: { check: Check; models: PackModel[] }) {
  const names = check.noRecipe.map((id) => models.find((m) => m.id === id)).map((m) => (m ? modelLabel(m) : 'Battery'));
  return (
    <div className="flex flex-col gap-2" aria-label="Material check" role="group">
      {check.needs.length > 0 && (
        <>
          <span className="genie-label">Materials</span>
          <ul className="flex flex-col gap-1 text-sm">
            {check.needs.map((n) => (
              <li key={n.material.id}>
                <span className="font-semibold">{n.material.name}:</span> need {formatQuantity(n.need, n.material.unit)}, {formatQuantity(n.free)} free
                {n.short > 0 && <span className="font-semibold text-genie-danger-fg">, {formatQuantity(n.short)} short</span>}
              </li>
            ))}
          </ul>
          {check.short.length === 0 && check.noRecipe.length === 0 && <p className="text-sm font-semibold text-genie-success-fg">All materials are there.</p>}
        </>
      )}
      {names.length > 0 && <KindNotice title={`No recipe yet: ${names.join(', ')}.`} next="The materials of this battery are not checked or reserved. Add the recipe under Materials first." />}
    </div>
  );
}
