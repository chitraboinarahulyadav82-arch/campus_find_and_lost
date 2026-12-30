'use strict';
(function () {
  const charts = new Map();
  const colors = ['#2463a6', '#35a39a', '#e4a33a', '#7164bd', '#16835f', '#718096'];
  const base = {
    responsive: true, maintainAspectRatio: false, animation: false,
    plugins: { legend: { labels: { color: '#334866', boxWidth: 12, usePointStyle: true } } }
  };
  function render(canvas, type, data, options, hasData) {
    if (!canvas) return;
    const parent = canvas.parentElement;
    let empty = parent.querySelector('.chart-empty');
    if (!empty) {
      empty = document.createElement('p');
      empty.className = 'chart-empty';
      empty.textContent = 'No data available yet.';
      parent.appendChild(empty);
    }
    const current = charts.get(canvas.id);
    if (!hasData) {
      current?.destroy(); charts.delete(canvas.id);
      canvas.hidden = true; empty.hidden = false;
      return;
    }
    canvas.hidden = false; empty.hidden = true;
    if (current && current.config.type === type) {
      current.data = data; current.options = options; current.update('none');
    } else {
      current?.destroy();
      charts.set(canvas.id, new Chart(canvas, { type, data, options }));
    }
  }
  function drawGroupedMonthlyChart(canvas, rows = []) {
    const series = [['lost','Lost','#d65562'], ['found','Found','#2463a6'], ['recovered','Recovered','#16835f']];
    render(canvas, 'line', { labels: rows.map(r => r.month), datasets: series.map(([key,label,color]) => ({
      label, data: rows.map(r => Number(r[key]) || 0), borderColor: color, backgroundColor: color,
      tension: 0.25, pointRadius: 3, borderWidth: 2
    })) }, { ...base, scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } } },
    rows.some(r => series.some(([key]) => Number(r[key]) > 0)));
  }
  function drawDoughnutChart(canvas, labels = [], values = []) {
    render(canvas, 'doughnut', { labels, datasets: [{ data: values, backgroundColor: colors, borderWidth: 2, borderColor: '#fff' }] },
      { ...base, cutout: '62%', plugins: { legend: { position: 'bottom', labels: { color: '#334866', boxWidth: 12 } } } },
      values.some(v => v > 0));
  }
  function drawBarChart(canvas, labels = [], values = [], { color = '#2463a6' } = {}) {
    render(canvas, 'bar', { labels, datasets: [{ label: 'Reports', data: values, backgroundColor: color, borderRadius: 5 }] },
      { ...base, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } },
        x: { grid: { display: false } } } }, values.some(v => v > 0));
  }
  window.CampusCharts = { drawGroupedMonthlyChart, drawDoughnutChart, drawBarChart };
})();
