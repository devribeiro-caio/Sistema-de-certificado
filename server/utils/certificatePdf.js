const PDFDocument = require('pdfkit');

const FORMIS_BLUE = '#005B9A';
const FORMIS_NAVY = '#123B5D';
const FORMIS_TEXT = '#263F52';
const FORMIS_MUTED = '#60788A';

function hiddenMeasurementField(field) {
  return /observa.{0,5}o\s+do\s+recebimento|embalar\s+produtos|padr[aã]o\s+de\s+refer[eê]ncia/i.test(`${field?.key || ''} ${field?.label || ''}`);
}

function writeBarometerResults(document, certificate) {
  const points = certificate.measurements?.points || [];
  if (!points.length) return;
  const columns = [['Ponto', 'point'], ['VC Carga', 'referenceLoading'], ['VM Carga', 'readingLoading'], ['Erro Carga', 'errorLoading'], ['Incerteza Carga', 'uncertaintyLoading'], ['VC Desc.', 'referenceUnloading'], ['VM Desc.', 'readingUnloading'], ['Erro Desc.', 'errorUnloading'], ['Incerteza Desc.', 'uncertaintyUnloading']];
  const widths = [42, 52, 58, 48, 62, 52, 58, 48, 62];
  const left = 50;
  document.moveDown().fillColor('#10252d').fontSize(11).text('RESULTADOS DE CALIBRACAO').moveDown(.4);
  let y = document.y;
  let x = left;
  document.fontSize(7);
  columns.forEach(([label], index) => { document.rect(x, y, widths[index], 18).fill('#10252d'); document.fillColor('#fff').text(label, x + 3, y + 6, { width: widths[index] - 6 }); x += widths[index]; });
  y += 18;
  points.forEach((point) => { x = left; columns.forEach(([_, key], index) => { document.rect(x, y, widths[index], 17).strokeColor('#d5dde0').stroke(); document.fillColor('#26363d').text(String(point[key] ?? point.point ?? '-'), x + 3, y + 5, { width: widths[index] - 6 }); x += widths[index]; }); y += 17; });
  document.y = y + 8;
}

function writeDetectorGasResults(document, certificate) {
  const measurements = certificate.measurements || {};
  const fields = certificate.templateSnapshot.measurementFields || [];
  const gasFields = new Set(['co', 'o2', 'lel', 'h2s'].flatMap((gas) => [`${gas}ConventionalValue`, `${gas}IndicatedValue`, `${gas}Error`, `${gas}Uncertainty`, `${gas}CoverageFactor`, `${gas}EffectiveDegrees`]));
  const gasRows = [['CO', 'ppm', 'co'], ['O2', '%vol', 'o2'], ['LEL', '%LEL', 'lel'], ['H2S', 'ppm', 'h2s']]
    .filter(([, , gas]) => fields.some((field) => field.key.startsWith(gas)));
  const commonFields = fields.filter((field) => !gasFields.has(field.key) && field.key !== 'additionalGasResults' && !hiddenMeasurementField(field));
  document.moveDown().fillColor('#10252d').fontSize(11).text('CONDICOES DA CALIBRACAO').moveDown(.3);
  commonFields.forEach((field) => document.fontSize(9).fillColor('#26363d').text(`${field.label}: ${measurements[field.key] || '-'}${field.unit ? ` ${field.unit}` : ''}`));
  document.moveDown(.5).fillColor('#10252d').fontSize(11).text('RESULTADOS POR GAS').moveDown(.4);
  const columns = [['Gas', 55], ['VC', 75], ['VM', 75], ['Erro', 65], ['±IE', 75], ['k', 55], ['Veff', 95]];
  const left = 50;
  let y = document.y;
  let x = left;
  document.fontSize(7);
  columns.forEach(([label, width]) => { document.rect(x, y, width, 22).fill(FORMIS_BLUE); document.fillColor('#fff').text(label, x + 4, y + 7, { width: width - 8, align: 'center' }); x += width; });
  y += 22;
  gasRows.forEach(([label, unit, gas]) => {
    const values = [`${label} (${unit})`, measurements[`${gas}ConventionalValue`] || '-', measurements[`${gas}IndicatedValue`] || '-', measurements[`${gas}Error`] || '-', measurements[`${gas}Uncertainty`] || '-', measurements[`${gas}CoverageFactor`] || '-', measurements[`${gas}EffectiveDegrees`] || '-'];
    x = left;
    columns.forEach(([, width], index) => { document.rect(x, y, width, 22).fillColor(index === 0 ? '#EAF3F8' : '#fff').fill().strokeColor('#B8CBD8').stroke(); document.fillColor(FORMIS_TEXT).fontSize(8).text(String(values[index]), x + 4, y + 7, { width: width - 8, align: index === 0 ? 'left' : 'center' }); x += width; });
    y += 22;
  });
  if (measurements.additionalGasResults) { document.y = y + 7; document.fontSize(9).fillColor('#26363d').text(`Demais gases: ${measurements.additionalGasResults}`); y = document.y; }
  document.y = y + 8;
}

function writeSignatureBlock(document) {
  const y = Math.max(document.y + 28, 660);
  document.strokeColor('#B8CBD8');
  document.moveTo(55, y).lineTo(245, y).stroke();
  document.moveTo(350, y).lineTo(540, y).stroke();
  document.fillColor(FORMIS_TEXT).fontSize(10)
    .text('Leandro', 55, y + 7, { width: 190, align: 'center' })
    .text('Sabrine', 350, y + 7, { width: 190, align: 'center' });
  document.fillColor(FORMIS_MUTED).fontSize(8)
    .text('Tecnico executante | assinatura', 55, y + 22, { width: 190, align: 'center' })
    .text('Responsavel tecnica | assinatura', 350, y + 22, { width: 190, align: 'center' });
}

function writeAnemometerResults(document, certificate) {
  const measurements = { ...(certificate.templateSnapshot.measurementConfig?.defaultMeasurements || {}), ...(certificate.measurements || {}) };
  const fields = certificate.templateSnapshot.measurementFields || [];
  const commonFields = fields.filter((field) => !['referencePoints', 'conventionalValue', 'indicatedValue', 'error', 'uncertainty'].includes(field.key) && !hiddenMeasurementField(field));
  document.moveDown().fillColor('#10252d').fontSize(11).text('CONDICOES DA CALIBRACAO').moveDown(.3);
  commonFields.forEach((field) => document.fontSize(9).fillColor('#26363d').text(`${field.label}: ${measurements[field.key] || '-'}${field.unit ? ` ${field.unit}` : ''}`));
  document.moveDown(.5).fillColor('#10252d').fontSize(11).text('VELOCIDADE DO VENTO').moveDown(.4);
  const columns = [['Ponto', 43], ['VR (m/s)', 86], ['VM (m/s)', 86], ['Erro (m/s)', 78], ['IE (m/s)', 101], ['Veff', 101]];
  let y = document.y;
  let x = 50;
  columns.forEach(([label, width]) => { document.rect(x, y, width, 22).fill(FORMIS_BLUE); document.fillColor('#fff').fontSize(8).text(label, x + 4, y + 7, { width: width - 8, align: 'center' }); x += width; });
  y += 22;
  const points = measurements.anemometerPoints?.length ? measurements.anemometerPoints : (certificate.templateSnapshot.measurementConfig?.defaultPoints || []);
  points.forEach((point, index) => { x = 50; const values = [index + 1, point.reference || '-', point.reading || '-', point.error || '-', point.uncertainty || '-', point.effectiveDegrees || '>100']; columns.forEach(([, width], col) => { document.rect(x, y, width, 22).fillColor(col === 0 ? '#EAF3F8' : '#fff').fill().strokeColor('#B8CBD8').stroke(); document.fillColor(FORMIS_TEXT).fontSize(8).text(String(values[col]), x + 4, y + 7, { width: width - 8, align: 'center' }); x += width; }); y += 22; });
  document.y = y + 8;
}

function writeGenericExcelTables(document, certificate) {
  const tables = certificate.measurements?.excelTables || [];
  if (!tables.length) return;
  tables.forEach((table) => {
    if (document.y > 690) document.addPage();
    document.moveDown(.5).fillColor(FORMIS_NAVY).fontSize(11).text(String(table.title || 'TABELA TÉCNICA').toUpperCase()).moveDown(.3);
    const headers = (table.headers || []).slice(0, 8);
    if (headers.length < 2) return;
    const rows = (table.rows || []).slice(0, 40);
    const width = 495 / headers.length;
    const cell = (value) => String(value ?? '-').replace(/\s+/g, ' ').slice(0, 34);
    let y = document.y;
    const drawRow = (values, header = false) => {
      if (y > 750) { document.addPage(); y = 50; }
      values.forEach((value, index) => {
        const x = 50 + index * width;
        document.rect(x, y, width, 18).fillColor(header ? FORMIS_BLUE : '#fff').fill().strokeColor('#B8CBD8').stroke();
        document.fillColor(header ? '#fff' : FORMIS_TEXT).fontSize(7).text(cell(value), x + 3, y + 5, { width: width - 6, height: 10, ellipsis: true, align: header ? 'center' : 'left' });
      });
      y += 18;
    };
    drawRow(headers, true);
    rows.forEach((row) => drawRow(headers.map((_, index) => row[index] || '-')));
    document.y = y + 6;
  });
}

function streamCertificatePdf(certificate, res) {
  const document = new PDFDocument({ margin: 50, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename=${certificate.certificateNumber}.pdf`);
  document.pipe(res);
  document.fillColor(FORMIS_BLUE).fontSize(20).text('FORMIS CERTIFICA');
  document.moveDown(.4).fillColor(FORMIS_NAVY).fontSize(15).text(certificate.templateSnapshot.title);
  document.fontSize(9).fillColor(FORMIS_MUTED).text(`Certificado: ${certificate.certificateNumber}  |  Revisao: ${certificate.templateSnapshot.revision}`);
  document.moveDown().strokeColor(FORMIS_BLUE).lineWidth(1.5).moveTo(50, document.y).lineTo(545, document.y).stroke().lineWidth(1).moveDown();
  document.fillColor(FORMIS_NAVY).fontSize(11).text('IDENTIFICACAO').fontSize(10).fillColor(FORMIS_TEXT);
  const equipmentLabel = certificate.equipment.modelName || certificate.equipment.modelCode;
  const modelLabel = certificate.equipment.modelName || certificate.equipment.modelCode;
  document.text(`Cliente: ${certificate.customer.legalName}`);
  if (certificate.customer.address) document.text(`Endereco: ${certificate.customer.address}`);
  if (certificate.customer.document) document.text(`CPF/CNPJ: ${certificate.customer.document}`);
  document.text(`Ordem de servico: ${certificate.serviceOrder.number}`).text(`Equipamento: ${equipmentLabel}`).text(`Modelo: ${modelLabel}    Serie: ${certificate.equipment.serialNumber || 'Nao informada'}`);
  if (certificate.equipment.manufacturer) document.text(`Fabricante: ${certificate.equipment.manufacturer}`);
  document.moveDown().text(certificate.templateSnapshot.introText);
  document.x = 50;
  if (certificate.templateSnapshot.templateKey === 'barometer-altimeter') {
    document.moveDown().fillColor('#10252d').fontSize(11).text('CONDICOES DA CALIBRACAO').moveDown(.3);
    certificate.templateSnapshot.measurementFields.filter((field) => !hiddenMeasurementField(field)).forEach((field) => document.fontSize(10).fillColor('#26363d').text(`${field.label}: ${certificate.measurements?.[field.key] || '-'}${field.unit ? ` ${field.unit}` : ''}`));
    writeBarometerResults(document, certificate);
  } else if (certificate.templateSnapshot.templateKey === 'standard-detector-gases') {
    writeDetectorGasResults(document, certificate);
  } else if (certificate.templateSnapshot.templateKey === 'anemometer-base') {
    writeAnemometerResults(document, certificate);
  } else {
    document.moveDown().fillColor('#10252d').fontSize(11).text('RESULTADOS').moveDown(.4);
    certificate.templateSnapshot.measurementFields.filter((field) => !hiddenMeasurementField(field)).forEach((field) => document.fontSize(10).fillColor('#26363d').text(`${field.label}: ${certificate.measurements?.[field.key] || '-'}${field.unit ? ` ${field.unit}` : ''}`));
  }
  writeGenericExcelTables(document, certificate);
  document.x = 50;
  if (certificate.notes) document.moveDown().text(`Observacoes: ${certificate.notes}`);
  document.x = 50;
  writeSignatureBlock(document);
  document.y = Math.min(document.page.height - 70, document.y + 58);
  document.moveDown().strokeColor('#B8CBD8').moveTo(50, document.y).lineTo(545, document.y).stroke().moveDown(.25).fontSize(9).fillColor(FORMIS_MUTED).text('Laboratorio Formis Instrumentos de Medicao').text(`Emissao: ${new Intl.DateTimeFormat('pt-BR').format(certificate.issuedAt)}`).moveDown().fontSize(8).text(`Codigo de verificacao: ${certificate.publicCode}`);
  document.end();
}

module.exports = { streamCertificatePdf };
