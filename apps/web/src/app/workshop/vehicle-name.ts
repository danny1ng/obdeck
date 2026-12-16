import type { Vehicle } from '@obdeck/contracts';

export const vehicleName = ({ make, model }: Pick<Vehicle, 'make' | 'model'>): string =>
  model ? `${make} ${model}` : make;
