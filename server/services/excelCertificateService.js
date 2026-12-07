const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

const DEFAULT_ROOT = path.resolve(__dirname, '../../../2026');
let indexCache = null;

function clean(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function orderNumberFromFile(fileName) {
  const match = clean(fileName).match(/^(?:OS[\s_-]*)?(\d+)(?:-\d{2})?(?=\s*[-_ ]|\.|$)/i);
  return match ? match[1] : '';
}

function valuesFromRows(rows) {
  return rows.flatMap((row) => row.map(clean));
}

function findValue(rows, pattern) {
  for (const row of rows) {
    for (let index = 0; index < row.length; index += 1) {
      if (pattern.test(clean(row[index]))) {
        const next = row.slice(index + 1).map(clean).find(Boolean);
        if (next) return next;
      }
    }
  }
  return '';
}

function findRawValue(rows, pattern) {
  for (const row of rows) {
    for (let index = 0; index < row.length; index += 1) {
      if (pattern.test(clean(row[index]))) {
        const next = row.slice(index + 1).find((value) => value !== undefined && value !== null && String(value).trim() !== '');
        if (next !== undefined) return next;
      }
    }
  }
  return '';
}

function rowContaining(rows, pattern) {
  return rows.find((row) => row.some((value) => pattern.test(clean(value)))) || [];
}

function genericTablesFromRows(rows) {
  const source = rows.map((row) => row.map(clean));
  const tables = [];
  for (let index = 0; index < source.length - 1; index += 1) {
    const header = source[index];
    const nonEmpty = header.filter(Boolean);
    const next = source[index + 1];
    if (nonEmpty.length < 3 || next.filter(Boolean).length < 2) continue;
    const data = [];
    for (let cursor = index + 1; cursor < source.length && data.length < 40; cursor += 1) {
      const row = source[cursor];
      if (row.filter(Boolean).length < 2) break;
      data.push(row.slice(0, 12));
    }
    if (!data.length) continue;
    const title = index > 0 && source[index - 1].filter(Boolean).length <= 2
      ? source[index - 1].filter(Boolean).join(' - ')
      : 'Resultados';
    tables.push({ title, headers: header.slice(0, 12), rows: data });
    index += data.length;
  }
  return tables.slice(0, 6);
}

function formatCalibrationDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const day = String(value.getUTCDate()).padStart(2, '0');
    const month = String(value.getUTCMonth() + 1).padStart(2, '0');
    return `${day}/${month}/${value.getUTCFullYear()}`;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) return `${String(parsed.d).padStart(2, '0')}/${String(parsed.m).padStart(2, '0')}/${parsed.y}`;
  }
  const text = clean(value);
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:T|$)/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const brazilian = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);
  if (brazilian) {
    const year = brazilian[3].length === 2 ? `20${brazilian[3]}` : brazilian[3];
    return `${brazilian[1].padStart(2, '0')}/${brazilian[2].padStart(2, '0')}/${year}`;
  }
  return text;
}

function traceabilityFromRows(rows) {
  const exact = rows.findIndex((row) => row.some((value) => /^(rastreabilidade|rastreabilidade dos padr[oõ]es?)$/i.test(clean(value))));
  if (exact >= 0) {
    const values = rows.slice(exact + 1, exact + 12).map((row) => clean(row.find(Boolean))).filter(Boolean);
    if (values.length) return values.join(' | ');
  }
  const candidates = rows.flatMap((row) => {
    const text = row.map(clean).filter(Boolean).join(' | ');
    return /(?:certificado|padr[aã]o|rbc|inmetro|rastreabilidade|material de refer[eê]ncia|cilindro|lote)/i.test(text) && !/cliente|cnpj|endereco|endereço/i.test(text) ? [text] : [];
  });
  return [...new Set(candidates)].slice(0, 12).join(' | ');
}

function gasResult(rows, gas) {
  const row = rows.find((item) => new RegExp(`GÁS\\s+PADRÃO\\s+${gas}`, 'i').test(clean(item[6])));
  if (!row) return {};
  return {
    conventionalValue: clean(row[10]),
    indicatedValue: clean(row[12]),
    error: clean(row[14]),
    uncertainty: clean(row[16]),
    coverageFactor: clean(row[18]),
    effectiveDegrees: clean(row[19])
  };
}

function parseWorkbook(filePath) {
  const workbook = XLSX.readFile(filePath, { cellFormula: false, cellDates: true });
  const reportName = workbook.SheetNames.find((name) => /relat/i.test(name)) || workbook.SheetNames[0];
  const rows = XLSX.utils.sheet_to_json(workbook.Sheets[reportName], { header: 1, defval: '', raw: false });
  const rawRows = XLSX.utils.sheet_to_json(workbook.Sheets[reportName], { header: 1, defval: '', raw: true });
  const flat = valuesFromRows(rows);
  const measurements = {};
  const date = formatCalibrationDate(findRawValue(rawRows, /data\s+de\s+calibra/i));
  const temperature = findValue(rows, /^\(?temperatura/i);
  const humidity = findValue(rows, /^(umidade|UR)/i);
  if (date) measurements.calibrationDate = date;
  if (temperature) measurements.temperature = temperature;
  if (humidity) measurements.humidity = humidity;
  const traceability = traceabilityFromRows(rows);
  if (traceability) measurements.traceability = traceability;
  if (flat.some((value) => /gás\s+padrão\s+(co|o2|lel|h2s)/i.test(value))) {
    const gasRows = rows.filter((row) => /gás\s+padrão/i.test(clean(row[6])));
    measurements.gasStandards = gasRows.map((row) => clean(row[6])).join(' | ');
    for (const gas of ['CO', 'O2', 'LEL', 'H2S']) {
      const result = gasResult(rows, gas);
      const key = gas.toLowerCase();
      if (Object.keys(result).length) {
        measurements[`${key}ConventionalValue`] = result.conventionalValue;
        measurements[`${key}IndicatedValue`] = result.indicatedValue;
        measurements[`${key}Error`] = result.error;
        measurements[`${key}Uncertainty`] = result.uncertainty;
        measurements[`${key}CoverageFactor`] = result.coverageFactor;
        measurements[`${key}EffectiveDegrees`] = result.effectiveDegrees;
      }
    }
    const knownGases = new Set(['CO', 'O2', 'LEL', 'H2S']);
    const additional = gasRows.filter((row) => {
      const match = clean(row[6]).match(/gás\s+padrão\s+(.+)/i);
      return match && !knownGases.has(match[1].trim().toUpperCase());
    }).map((row) => `${clean(row[6])}: VC=${clean(row[10])}; VM=${clean(row[12])}; Erro=${clean(row[14])}; Incerteza=${clean(row[16])}`);
    if (additional.length) measurements.additionalGasResults = additional.join(' | ');
  }
  const referenceStandard = findValue(rows, /padr[aã]o\s+(?:de\s+)?refer[eê]ncia/i);
  if (referenceStandard) measurements.referenceStandard = referenceStandard;
  const referenceCertificate = findValue(rows, /certificado\s+(?:do\s+)?padr[aã]o|certificado\s+de\s+refer[eê]ncia/i);
  if (referenceCertificate) measurements.referenceCertificate = referenceCertificate;
  const windStart = rows.findIndex((row) => row.some((value) => /velocidade\s+do\s+vento/i.test(clean(value))));
  if (windStart >= 0) {
    measurements.anemometerPoints = rows.slice(windStart + 3).map((row) => ({
      reference: clean(row[8]), reading: clean(row[10]), error: clean(row[12]), uncertainty: clean(row[14]), effectiveDegrees: clean(row[17])
    })).filter((point) => point.reference && /^[-+]?\d/.test(point.reference)).slice(0, 20);
  }
  const barometerStart = rows.findIndex((row) => row.some((value) => /press[aã]o\s+si/i.test(clean(value))));
  if (barometerStart >= 0) {
    measurements.points = rows.slice(barometerStart + 2).map((row) => ({
      point: Number.isFinite(Number(row[1])) ? String(Math.round(Number(row[1]) * 10000 * 100) / 100).replace(/\.0$/, '') : clean(row[1]),
      referenceLoading: clean(row[3]), readingLoading: clean(row[5]), errorLoading: clean(row[7]), uncertaintyLoading: clean(row[9]),
      coverageFactorLoading: clean(row[11]), effectiveDegreesLoading: clean(row[12]),
      referenceUnloading: clean(row[14]), readingUnloading: clean(row[16]), errorUnloading: clean(row[18]), uncertaintyUnloading: clean(row[20]),
      coverageFactorUnloading: clean(row[22]), effectiveDegreesUnloading: clean(row[23])
    })).filter((point) => point.point && /^[-+]?\d/.test(point.point)).slice(0, 8);
  }
  const notes = rowContaining(rows, /^observa/i).map(clean).filter(Boolean).join(' ');
  if (notes) measurements.observations = notes;
  const tables = genericTablesFromRows(rows);
  if (tables.length) measurements.excelTables = tables;
  return measurements;
}

function buildIndex(root) {
  const index = new Map();
  if (!fs.existsSync(root)) return index;
  const visit = (directory) => {
    for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, item.name);
      if (item.isDirectory()) visit(fullPath);
      else if (/\.(xls|xlsx|xlsm)$/i.test(item.name)) {
        const order = orderNumberFromFile(item.name);
        if (order && !index.has(order)) index.set(order, fullPath);
      }
    }
  };
  visit(root);
  return index;
}

function getIndex() {
  const root = process.env.CERTIFICATES_2026_DIR || DEFAULT_ROOT;
  if (!indexCache || indexCache.root !== root) indexCache = { root, files: buildIndex(root) };
  return indexCache;
}

function measurementsFromExcel(orderNumber) {
  const order = String(orderNumber || '').replace(/\D/g, '');
  const filePath = getIndex().files.get(order);
  if (!filePath) return {};
  try { return parseWorkbook(filePath); } catch (error) { console.error(`Falha ao ler planilha da OS ${order}:`, error.message); return {}; }
}

function measurementsFromBaseModel(equipmentName, sourceDirectory) {
  const root = getIndex().root;
  if ((!equipmentName && !sourceDirectory) || !fs.existsSync(root)) return {};
  const normalizeDirectory = (value) => clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').toUpperCase();
  const requested = [sourceDirectory, equipmentName].filter(Boolean).map(normalizeDirectory);
  const directory = fs.readdirSync(root, { withFileTypes: true }).find((item) => item.isDirectory() && requested.includes(normalizeDirectory(item.name)));
  if (!directory) return {};
  const folder = path.join(root, directory.name);
  const file = fs.readdirSync(folder).find((name) => /\.(xls|xlsx|xlsm)$/i.test(name) && !/^\d+(-\d{2})?\s*-/.test(name));
  if (!file) return {};
  try { return parseWorkbook(path.join(folder, file)); } catch (error) { console.error(`Falha ao ler modelo-base ${file}:`, error.message); return {}; }
}

function technicalFiles(root = process.env.CERTIFICATES_2026_DIR || DEFAULT_ROOT) {
  const files = [];
  const visit = (directory) => {
    if (!fs.existsSync(directory)) return;
    for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, item.name);
      if (item.isDirectory()) visit(fullPath);
      else if (/\.(xls|xlsx|xlsm)$/i.test(item.name)) {
        const orderNumber = orderNumberFromFile(item.name);
        if (orderNumber) files.push({ fullPath, fileName: item.name, orderNumber });
      }
    }
  };
  visit(root);
  return files;
}

function measurementsFromFile(filePath) {
  return parseWorkbook(filePath);
}

module.exports = { measurementsFromBaseModel, measurementsFromExcel, measurementsFromFile, technicalFiles };
