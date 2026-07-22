export const sortColumnsAlphabetically = <T extends { label: string }>(
  columns: T[],
): T[] =>
  [...columns].sort((a, b) =>
    a.label.localeCompare(b.label, undefined, {
      sensitivity: "base",
      numeric: true,
    }),
  );
