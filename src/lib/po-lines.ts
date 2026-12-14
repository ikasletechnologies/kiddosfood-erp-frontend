// Purchase Order form line helpers.
// A completely blank row (no material, no quantity, no price) - e.g. an extra
// "Add new line item" left empty - is ignored: it neither blocks saving nor
// gets sent. A partly filled row must be completed (or removed).

export interface POFormLine {
  materialId?: string | null;
  quantity?: number | string | null;
  price?: number | string | null;
}

const positive = (v: unknown) => Number(v) > 0;

export function isBlankPOLine(line: POFormLine): boolean {
  return !line.materialId && !positive(line.quantity) && !positive(line.price);
}

/** The rows that will actually be saved (blank rows dropped, order kept). */
export function filledPOLines<T extends POFormLine>(lines: T[]): T[] {
  return lines.filter(l => !isBlankPOLine(l));
}

/** Validation messages for the line items; empty when the lines can be saved. */
export function poLineErrors(lines: POFormLine[]): string[] {
  const errs: string[] = [];
  if (filledPOLines(lines).length === 0) {
    errs.push("Please add at least one item");
    return errs;
  }
  lines.forEach((line, i) => {
    if (isBlankPOLine(line)) return;
    const row = `Row ${i + 1}`;
    if (!line.materialId) errs.push(`${row}: select a material (or remove the row).`);
    if (!positive(line.quantity)) errs.push(`${row}: quantity must be greater than zero.`);
    if (!positive(line.price)) errs.push(`${row}: enter a unit price greater than zero.`);
  });
  return errs;
}
