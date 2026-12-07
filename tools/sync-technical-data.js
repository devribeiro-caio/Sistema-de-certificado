const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { measurementsFromFile, technicalFiles } = require('../server/services/excelCertificateService');

const apiUrl = String(process.env.FORMIS_API_URL || 'https://sistema-de-certificado.onrender.com/api').replace(/\/+$/, '');
const root = process.env.CERTIFICATES_2026_DIR || path.resolve(__dirname, '../../2026');
const email = String(process.env.FORMIS_SYNC_EMAIL || '').trim();
const password = String(process.env.FORMIS_SYNC_PASSWORD || '');

async function main() {
  if (!email || !password) throw new Error('Defina FORMIS_SYNC_EMAIL e FORMIS_SYNC_PASSWORD nas variaveis do Windows.');
  const login = await axios.post(`${apiUrl}/auth/login`, { email, password }, { timeout: 30000 });
  if (login.data?.user?.role !== 'ADMIN') throw new Error('A conta do sincronizador precisa ter perfil ADMIN.');
  const token = login.data.token;
  const candidates = technicalFiles(root);
  const baseFiles = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = fs.readdirSync(path.join(root, entry.name)).find((name) => /\.(xls|xlsx|xlsm)$/i.test(name) && !/^OS?[\s_-]*\d+/i.test(name));
    if (file) baseFiles.push({ equipmentModel: entry.name, fullPath: path.join(root, entry.name, file) });
  }
  for (const item of baseFiles) {
    try {
      const measurements = measurementsFromFile(item.fullPath);
      if (!Object.keys(measurements).length) continue;
      await axios.post(`${apiUrl}/technical-data/sync`, { recordType: 'EQUIPMENT_BASE', equipmentModel: item.equipmentModel, measurements, sourceUpdatedAt: fs.statSync(item.fullPath).mtime.toISOString() }, { headers: { Authorization: `Bearer ${token}` }, timeout: 30000 });
      console.log(`Modelo-base sincronizado: ${item.equipmentModel}`);
    } catch (error) { console.error(`Falha no modelo-base ${item.equipmentModel}: ${error.response?.data?.error || error.message}`); }
  }
  const latestByOrder = new Map();
  for (const item of candidates) {
    const stat = fs.statSync(item.fullPath);
    const previous = latestByOrder.get(item.orderNumber);
    if (!previous || stat.mtimeMs > previous.mtimeMs) latestByOrder.set(item.orderNumber, { ...item, mtimeMs: stat.mtimeMs });
  }
  let synced = 0;
  for (const item of latestByOrder.values()) {
    try {
      const measurements = measurementsFromFile(item.fullPath);
      if (!Object.keys(measurements).length) { console.log(`Ignorado sem dados: OS ${item.orderNumber}`); continue; }
      const relative = path.relative(root, item.fullPath);
      const equipmentModel = path.dirname(relative) === '.' ? '' : path.basename(path.dirname(relative));
      const response = await axios.post(`${apiUrl}/technical-data/sync`, {
        orderNumber: item.orderNumber,
        equipmentModel,
        measurements,
        sourceUpdatedAt: new Date(item.mtimeMs).toISOString()
      }, { headers: { Authorization: `Bearer ${token}` }, timeout: 30000 });
      synced += 1;
      console.log(`Sincronizada OS ${item.orderNumber}: ${response.data.fields} campos`);
    } catch (error) {
      console.error(`Falha na OS ${item.orderNumber}: ${error.response?.data?.error || error.message}`);
    }
  }
  console.log(`Concluido: ${synced} OS sincronizadas a partir de ${root}.`);
}

main().catch((error) => { console.error(`Sincronizacao interrompida: ${error.response?.data?.error || error.message}`); process.exitCode = 1; });
