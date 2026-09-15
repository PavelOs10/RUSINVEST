export type TireOccupant = {
  id: string;
  number: string;
  manufacturer: string | null;
  model: string | null;
  size: string | null;
  positionCode: string;
  positionLabel: string;
};

export class TireOpError extends Error {
  code: string;
  httpStatus: number;
  occupant?: TireOccupant;

  constructor(message: string, code: string, opts?: { status?: number; occupant?: TireOccupant }) {
    super(message);
    this.name = "TireOpError";
    this.code = code;
    this.httpStatus = opts?.status ?? 409;
    this.occupant = opts?.occupant;
  }
}
