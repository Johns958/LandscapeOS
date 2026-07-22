import xlsx from "xlsx";

const workbookPath = "C:/Users/johns/OneDrive/Desktop/LandscapeOS_Complete_Seed_Catalog_v1 (1).xlsx";
const workbook = xlsx.readFile(workbookPath);

console.log(JSON.stringify(workbook.SheetNames, null, 2));
for (const sheetName of workbook.SheetNames) {
  const worksheet = workbook.Sheets[sheetName];
  const rows = xlsx.utils.sheet_to_json(worksheet, { header: 1, raw: false });
  console.log(`\n=== ${sheetName} ===`);
  rows.slice(0, 5).forEach((row, index) => {
    console.log(`${index + 1}: ${JSON.stringify(row)}`);
  });
}
