export class DomainError extends Error {
  httpStatus: number;
  code: string;

  constructor(message: string, httpStatus = 400, code = "DOMAIN_ERROR") {
    super(message);
    this.name = "DomainError";
    this.httpStatus = httpStatus;
    this.code = code;
  }
}
