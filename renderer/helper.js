// Скрытое окно: рисует на скриншоте сетку 0..1000 и красные крестики прошлых кликов.
miku.on('annotate', (id, url, marks) => {
  const img = new Image();
  img.onload = () => {
    const c = document.getElementById('c'); const W = img.width, H = img.height;
    c.width = W; c.height = H; const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    g.lineWidth = 1; g.font = Math.max(11, Math.round(W / 110)) + 'px sans-serif';
    for (let v = 100; v <= 900; v += 100) {
      const x = W * v / 1000, y = H * v / 1000;
      g.strokeStyle = 'rgba(255,0,200,0.45)'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
      g.strokeStyle = 'rgba(0,200,255,0.45)'; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
      g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3;
      g.strokeText(String(v), x + 2, 12); g.fillText(String(v), x + 2, 12);
      g.strokeText(String(v), 2, y - 2); g.fillText(String(v), 2, y - 2);
      g.lineWidth = 1;
    }
    for (const m of marks || []) {
      const x = W * m[0] / 1000, y = H * m[1] / 1000, r = Math.max(8, W / 90);
      g.strokeStyle = '#ff1744'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); g.stroke();
      g.beginPath(); g.arc(x, y, r * 1.4, 0, 6.283); g.stroke();
    }
    miku.send('annotate:result', id, c.toDataURL('image/jpeg', 0.72).split(',')[1]);
  };
  img.onerror = () => miku.send('annotate:result', id, null);
  img.src = url;
});
