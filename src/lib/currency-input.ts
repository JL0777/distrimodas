export function formatCOPInput(value: string | number): string {
  const digits = String(value).replace(/\D/g, "");
  return digits ? Number(digits).toLocaleString("es-CO") : "";
}

export function parseCOPInput(value: string): number {
  return Number(value.replace(/\D/g, "")) || 0;
}

export function parseCodigoManualInput(value: string): number {
  return parseCOPInput(value);
}

export function normalizarCodigo(value: number): number {
  return value > 0 && value < 1000 ? value * 1000 : value;
}
