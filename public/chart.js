'use strict';
window.drawChart = async (container, rows) => {
  const worker = new Worker('/assets/totals.js');
  try {
    const shares = await new Promise((resolve, reject) => {
      worker.onmessage = (event) => resolve(event.data);
      worker.onerror = reject;
      worker.postMessage(rows.map((row) => row.sum));
    });
    const title = document.createElement('h3');
    title.textContent = '品目別の金額構成（税抜）';
    container.replaceChildren(title);
    rows.forEach((row, i) => {
      const label = document.createElement('label');
      const bar = document.createElement('progress');
      bar.max = 100;
      bar.value = shares[i];
      label.textContent = `${row.name}　¥${row.sum.toLocaleString('ja-JP')}（${shares[i].toFixed(1)}%）`;
      label.append(bar);
      container.append(label);
    });
    const note = document.createElement('p');
    note.textContent = 'chart.js を動的に読み込み、Web Worker で構成比を計算しました。';
    container.append(note);
  } finally {
    worker.terminate();
  }
};
