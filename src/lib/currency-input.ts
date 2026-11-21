export function formatCOPInput(value: string | number): string {
  const digits = String(value).replace(/\D/g, "");
  return digits ? Number(digits).toLocaleString("es-CO") : "";
}

export function parseCOPInput(value: string): number {
  return Number(value.replace(/\D/g, "")) || 0;
}

export function parseCodigoManualInput(value: string): number {
  const amount = parseCOPInput(value);
  if (!amount) return 0;
  return value.includes(".") || value.includes(",") ? amount : amount * 1000;
}
