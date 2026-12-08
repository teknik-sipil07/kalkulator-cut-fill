document.addEventListener('DOMContentLoaded', () => {
  const projectDateInput = document.getElementById('projectDate');
  if (projectDateInput && !projectDateInput.value) {
    projectDateInput.value = new Date().toISOString().split('T')[0];
  }

  const planModeSelect = document.getElementById('planMode');
  const slopeInputs = document.getElementById('slopeInputs');
  const generateGridBtn = document.getElementById('generateGridBtn');
  const fillSampleBtn = document.getElementById('fillSampleBtn');
  const calculateBtn = document.getElementById('calculateBtn');
  const resetBtn = document.getElementById('resetBtn');
  const exportCsvBtn = document.getElementById('exportCsvBtn');
  const printBtn = document.getElementById('printBtn');

  let lastCalculationData = [];

  planModeSelect.addEventListener('change', () => {
    if (planModeSelect.value === 'sloped') {
      slopeInputs.classList.remove('hidden');
    } else {
      slopeInputs.classList.add('hidden');
    }
    generateGridTable();
  });

  ['baseElevation', 'slopeX', 'slopeY', 'cellWidth', 'cellLength'].forEach(id => {
    document.getElementById(id).addEventListener('input', updatePlanLabels);
  });

  generateGridBtn.addEventListener('click', generateGridTable);

  fillSampleBtn.addEventListener('click', () => {
    generateGridTable();
    const rows = parseInt(document.getElementById('gridRows').value) || 3;
    const cols = parseInt(document.getElementById('gridCols').value) || 3;
    const baseElev = parseFloat(document.getElementById('baseElevation').value) || 10.0;

    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const input = document.getElementById(`pt_${r}_${c}`);
        if (input) {
          const offset = ((r - 1) * 0.25) - ((c - 1) * 0.20) + (Math.sin(r + c) * 0.15);
          input.value = (baseElev + offset).toFixed(2);
        }
      }
    }
    saveToLocalStorage();
  });

  calculateBtn.addEventListener('click', calculateCutAndFill);

  resetBtn.addEventListener('click', () => {
    if (confirm('Hapus semua data input dan mulai dari awal?')) {
      localStorage.removeItem('cutFillProData');
      document.getElementById('projectName').value = '';
      document.getElementById('projectLocation').value = '';
      document.getElementById('surveyorName').value = '';
      document.getElementById('resultsSection').classList.add('hidden');
      generateGridTable();
    }
  });

  exportCsvBtn.addEventListener('click', exportToCSV);
  printBtn.addEventListener('click', () => window.print());

  function getPlanElevation(r, c) {
    const baseElev = parseFloat(document.getElementById('baseElevation').value) || 0;
    if (planModeSelect.value === 'flat') {
      return baseElev;
    }
    const dx = parseFloat(document.getElementById('cellWidth').value) || 5;
    const dy = parseFloat(document.getElementById('cellLength').value) || 5;
    const slopeX = (parseFloat(document.getElementById('slopeX').value) || 0) / 100;
    const slopeY = (parseFloat(document.getElementById('slopeY').value) || 0) / 100;
    return baseElev + (c * dx * slopeX) + (r * dy * slopeY);
  }

  function updatePlanLabels() {
    const rows = parseInt(document.getElementById('gridRows').value) || 3;
    const cols = parseInt(document.getElementById('gridCols').value) || 3;
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const tag = document.getElementById(`plan_${r}_${c}`);
        if (tag) {
          tag.textContent = `Renc: ${getPlanElevation(r, c).toFixed(2)}m`;
        }
      }
    }
  }

  function getColLetter(index) {
    let letter = '';
    while (index >= 0) {
      letter = String.fromCharCode((index % 26) + 65) + letter;
      index = Math.floor(index / 26) - 1;
    }
    return letter;
  }

  function generateGridTable(savedValues = null) {
    const rows = Math.min(Math.max(parseInt(document.getElementById('gridRows').value) || 3, 1), 20);
    const cols = Math.min(Math.max(parseInt(document.getElementById('gridCols').value) || 3, 1), 20);
    const container = document.getElementById('elevationGridContainer');

    let html = '<table class="grid-input-table"><thead><tr><th>Baris \\ Kolom</th>';
    for (let c = 0; c <= cols; c++) {
      html += `<th>${getColLetter(c)}</th>`;
    }
    html += '</tr></thead><tbody>';

    for (let r = 0; r <= rows; r++) {
      html += `<tr><th>${r + 1}</th>`;
      for (let c = 0; c <= cols; c++) {
        const pointName = `${getColLetter(c)}${r + 1}`;
        const planVal = getPlanElevation(r, c).toFixed(2);
        const savedVal = savedValues && savedValues[`pt_${r}_${c}`] ? savedValues[`pt_${r}_${c}`] : '';
        html += `
          <td>
            <input type="number" step="0.01" id="pt_${r}_${c}" placeholder="${pointName}" value="${savedVal}" />
            <span class="plan-tag" id="plan_${r}_${c}">Renc: ${planVal}m</span>
          </td>`;
      }
      html += '</tr>';
    }
    html += '</tbody></table>';
    container.innerHTML = html;

    container.querySelectorAll('input').forEach(inp => {
      inp.addEventListener('input', saveToLocalStorage);
    });
  }
   function calculateCutAndFill() {
    const rows = parseInt(document.getElementById('gridRows').value) || 3;
    const cols = parseInt(document.getElementById('gridCols').value) || 3;
    const dx = parseFloat(document.getElementById('cellWidth').value) || 5;
    const dy = parseFloat(document.getElementById('cellLength').value) || 5;
    const area = dx * dy;

    const swellFactor = parseFloat(document.getElementById('swellFactor').value) || 1.25;
    const shrinkFactor = parseFloat(document.getElementById('shrinkFactor').value) || 1.20;
    const truckCapacity = parseFloat(document.getElementById('truckCapacity').value) || 6;

    const existing = [];
    for (let r = 0; r <= rows; r++) {
      existing[r] = [];
      for (let c = 0; c <= cols; c++) {
        const valStr = document.getElementById(`pt_${r}_${c}`).value;
        if (valStr === '' || isNaN(parseFloat(valStr))) {
          alert(`Elevasi pada titik ${getColLetter(c)}${r + 1} belum diisi!`);
          return;
        }
        existing[r][c] = parseFloat(valStr);
      }
    }

    let totalCutBank = 0;
    let totalFillCompacted = 0;
    lastCalculationData = [];

    const tbody = document.getElementById('cellDetailsBody');
    const heatmapContainer = document.getElementById('heatmapContainer');
    tbody.innerHTML = '';
    heatmapContainer.innerHTML = '';
    heatmapContainer.style.gridTemplateColumns = `repeat(${cols}, minmax(105px, 1fr))`;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const corners = [
          { ex: existing[r][c], pl: getPlanElevation(r, c) },
          { ex: existing[r][c + 1], pl: getPlanElevation(r, c + 1) },
          { ex: existing[r + 1][c], pl: getPlanElevation(r + 1, c) },
          { ex: existing[r + 1][c + 1], pl: getPlanElevation(r + 1, c + 1) }
        ];

        let sumCutH = 0;
        let sumFillH = 0;
        let sumEx = 0;
        let sumPl = 0;

        corners.forEach(pt => {
          const diff = pt.ex - pt.pl;
          sumEx += pt.ex;
          sumPl += pt.pl;
          if (diff > 0) sumCutH += diff;
          else if (diff < 0) sumFillH += Math.abs(diff);
        });

        const cellCut = (sumCutH / 4) * area;
        const cellFill = (sumFillH / 4) * area;
        const avgEx = sumEx / 4;
        const avgPl = sumPl / 4;
        const avgDiff = avgEx - avgPl;

        totalCutBank += cellCut;
        totalFillCompacted += cellFill;

        const cellLabel = `${getColLetter(c)}${r + 1}-${getColLetter(c + 1)}${r + 2}`;
        let statusHtml = '<span class="badge-zero">Datar / Nol</span>';
        let statusText = 'Seimbang';
        let heatBg = '#f1f5f9';
        let heatColor = '#334155';

        if (cellCut > 0 && cellFill > 0) {
          statusHtml = '<span class="badge-cut">Gali &amp; Timbun</span>';
          statusText = 'Cut & Fill';
          heatBg = '#fef3c7';
          heatColor = '#92400e';
        } else if (cellCut > 0) {
          statusHtml = '<span class="badge-cut">Galian (Cut)</span>';
          statusText = 'Cut';
          heatBg = '#fee2e2';
          heatColor = '#991b1b';
        } else if (cellFill > 0) {
          statusHtml = '<span class="badge-fill">Timbunan (Fill)</span>';
          statusText = 'Fill';
          heatBg = '#dbeafe';
          heatColor = '#1e40af';
        }

        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>${cellLabel}</strong></td>
          <td>${avgEx.toFixed(2)}</td>
          <td>${avgPl.toFixed(2)}</td>
          <td>${avgDiff >= 0 ? '+' : ''}${avgDiff.toFixed(2)}</td>
          <td>${cellCut.toFixed(2)}</td>
          <td>${cellFill.toFixed(2)}</td>
          <td>${statusHtml}</td>
        `;
        tbody.appendChild(tr);

        const heatDiv = document.createElement('div');
        heatDiv.className = 'heat-cell';
        heatDiv.style.backgroundColor = heatBg;
        heatDiv.style.color = heatColor;
        heatDiv.innerHTML = `
          <strong>${cellLabel}</strong>
          <div>&Delta;h: ${avgDiff >= 0 ? '+' : ''}${avgDiff.toFixed(2)} m</div>
          <small>C: ${cellCut.toFixed(1)} | F: ${cellFill.toFixed(1)} m&sup3;</small>
        `;
        heatmapContainer.appendChild(heatDiv);

        lastCalculationData.push({
          kotak: cellLabel,
          avgExisting: avgEx.toFixed(2),
          avgPlan: avgPl.toFixed(2),
          deltaH: avgDiff.toFixed(2),
          cut: cellCut.toFixed(2),
          fill: cellFill.toFixed(2),
          status: statusText
        });
      }
    }

    const totalCutLoose = totalCutBank * swellFactor;
    const truckTrips = Math.ceil(totalCutLoose / truckCapacity);
    const totalFillLoose = totalFillCompacted * shrinkFactor;
    const netBalance = totalCutBank - totalFillCompacted;

    document.getElementById('resCutBank').innerHTML = `${totalCutBank.toFixed(2)} m&sup3;`;
    document.getElementById('resCutLoose').innerHTML = `Lepas (Loose): ${totalCutLoose.toFixed(2)} m&sup3;`;
    document.getElementById('resTruckTrips').textContent = `${truckTrips} Rit`;
    document.getElementById('resFillCompacted').innerHTML = `${totalFillCompacted.toFixed(2)} m&sup3;`;
    document.getElementById('resFillLoose').innerHTML = `Kebutuhan Tanah Urug: ${totalFillLoose.toFixed(2)} m&sup3;`;
    document.getElementById('resNetBalance').innerHTML = `${Math.abs(netBalance).toFixed(2)} m&sup3;`;

    const netStatusEl = document.getElementById('resNetStatus');
    if (netBalance > 0.01) {
      netStatusEl.textContent = 'Surplus Galian (Tanah Buang)';
    } else if (netBalance < -0.01) {
      netStatusEl.textContent = 'Defisit Tanah (Perlu Datangkan Urug)';
    } else {
      netStatusEl.textContent = 'Seimbang (Zero Balance)';
    }

    document.getElementById('resultsSection').classList.remove('hidden');
    saveToLocalStorage();
  }

  function exportToCSV() {
    if (lastCalculationData.length === 0) return;
    const projName = document.getElementById('projectName').value || 'Proyek_Cut_Fill';
    let csv = `Laporan Perhitungan Cut & Fill - ${projName}\n`;
    csv += 'Kotak Grid,Rata-rata Existing (m),Rata-rata Rencana (m),Selisih Delta H (m),Volume Cut (m3),Volume Fill (m3),Keterangan\n';

    lastCalculationData.forEach(row => {
      csv += `${row.kotak},${row.avgExisting},${row.avgPlan},${row.deltaH},${row.cut},${row.fill},${row.status}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${projName.replace(/\s+/g, '_')}_CutFill.csv`;
    link.click();
  }

  function saveToLocalStorage() {
    const inputs = {};
    document.querySelectorAll('input, select').forEach(el => {
      if (el.id) inputs[el.id] = el.value;
    });
    localStorage.setItem('cutFillProData', JSON.stringify(inputs));
  }

  function loadFromLocalStorage() {
    const raw = localStorage.getItem('cutFillProData');
    if (!raw) {
      generateGridTable();
      return;
    }
    try {
      const saved = JSON.parse(raw);
      ['projectName', 'projectLocation', 'projectDate', 'surveyorName', 'gridRows', 'gridCols', 'cellWidth', 'cellLength', 'planMode', 'baseElevation', 'slopeX', 'slopeY', 'swellFactor', 'shrinkFactor', 'truckCapacity'].forEach(id => {
        if (saved[id] !== undefined && document.getElementById(id)) {
          document.getElementById(id).value = saved[id];
        }
      });
      if (planModeSelect.value === 'sloped') {
        slopeInputs.classList.remove('hidden');
      }
      generateGridTable(saved);
    } catch (e) {
      generateGridTable();
    }
  }

  loadFromLocalStorage();
}); 
