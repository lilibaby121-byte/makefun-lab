// Room renderer: pure-canvas silhouettes for every recognizable object.
function box(ctx, o, fill, stroke = '#0c0e14') {
  ctx.fillStyle = fill; ctx.strokeStyle = stroke; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(o.x, o.y, o.w, o.h, 6); ctx.fill(); ctx.stroke();
}
const BOOKS = ['#7a3b2e', '#2e5a6b', '#6b5a2e', '#3e6b3a', '#5a2e5e', '#8a6a3a'];
function drawKind(ctx, o, s) {
  const { x, y, w, h } = o;
  ctx.save();
  if (o.kind === 'shelf') { box(ctx, o, '#4a3421');
    for (let r = 0; r < 4; r++) { ctx.fillStyle = '#2c1e12'; ctx.fillRect(x + 8, y + 14 + r * (h / 4), w - 16, h / 4 - 12);
      for (let i = 0; i < 8; i++) { ctx.fillStyle = BOOKS[(i + r) % 6]; ctx.fillRect(x + 14 + i * (w - 28) / 8, y + 20 + r * (h / 4), (w - 40) / 8, h / 4 - 24); } }
    if (o.id === 'bookshelf' && !s.inventory.includes('brassKey')) { ctx.font = '30px serif'; ctx.fillText('🗝', x + w - 44, y + h * 0.62); }
  } else if (o.kind === 'clock') { ctx.fillStyle = '#e8dfc8'; ctx.strokeStyle = '#3a2c18'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, w / 2 - 6, 0, 7); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#222'; ctx.lineWidth = 6; ctx.beginPath();
    ctx.moveTo(x + w / 2, y + h / 2); ctx.lineTo(x + w / 2 - 34, y + h / 2 + 26);
    ctx.moveTo(x + w / 2, y + h / 2); ctx.lineTo(x + w / 2 + 18, y + h / 2 + 52); ctx.stroke();
    ctx.fillStyle = '#333'; ctx.font = 'bold 20px Georgia'; ctx.textAlign = 'center'; ctx.fillText('7:42', x + w / 2, y + h - 12);
  } else if (o.kind === 'door' || o.kind === 'exit') { box(ctx, o, o.kind === 'exit' ? '#1f4d3a' : '#3d2c1c');
    ctx.strokeStyle = '#c9a44d'; ctx.lineWidth = 3; ctx.strokeRect(x + 16, y + 18, w - 32, h * 0.42); ctx.strokeRect(x + 16, y + h * 0.55, w - 32, h * 0.36);
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(x + w - 26, y + h / 2, 8, 0, 7); ctx.fill();
    if (o.kind === 'exit') { ctx.font = 'bold 26px Georgia'; ctx.textAlign = 'center'; ctx.fillText('EXIT', x + w / 2, y + 44); }
  } else if (o.kind === 'desk') { box(ctx, { ...o, h: 26 }, '#5a4028'); box(ctx, { x: x + 14, y: y + 26, w: w - 28, h: h - 26 }, '#42301e');
    ctx.strokeStyle = '#c9a44d'; ctx.strokeRect(x + w / 2 - 55, y + 44, 110, 44);
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(x + w / 2, y + 66, 7, 0, 7); ctx.fill();
  } else if (o.kind === 'display') { box(ctx, o, 'rgba(120,180,200,0.28)', '#7fa8b8');
    ctx.fillStyle = '#8a6a3a'; ctx.fillRect(x + 18, y + h - 60, w - 36, 44);
    ctx.font = '44px serif'; ctx.textAlign = 'center'; ctx.fillText('🏺', x + w / 2, y + h / 2 + 14);
  } else if (o.kind === 'window') { box(ctx, o, '#16283e', '#4a5a6a');
    ctx.fillStyle = '#dfe9f5'; ctx.beginPath(); ctx.arc(x + w - 42, y + 42, 20, 0, 7); ctx.fill();
    ctx.strokeStyle = '#8aa'; for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(x + i * w / 4, y); ctx.lineTo(x + i * w / 4, y + h); ctx.stroke(); }
  } else if (o.kind === 'panel' || o.kind === 'breaker') { box(ctx, o, '#33414a', '#9fb4c0');
    ctx.fillStyle = s.flags.power ? '#7dff9a' : '#ff5a4d'; ctx.beginPath(); ctx.arc(x + 34, y + 36, 11, 0, 7); ctx.fill();
    ctx.strokeStyle = '#cfe'; for (let i = 0; i < 4; i++) ctx.strokeRect(x + 22, y + 64 + i * 44, w - 44, 30);
    if (o.kind === 'breaker') { ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 9; ctx.beginPath();
      ctx.moveTo(x + w / 2, y + 60); ctx.lineTo(x + w / 2 + (s.flags.breakerOff ? -34 : 34), y + 130); ctx.stroke(); }
  } else if (o.kind === 'graffiti') { box(ctx, o, '#2e3a40');
    ctx.font = 'bold 54px Georgia'; ctx.textAlign = 'center';
    ctx.fillStyle = s.flags.power ? '#ffd166' : '#46545c'; ctx.fillText(s.flags.power ? '63' : '??', x + w / 2, y + h / 2 + 6);
    ctx.font = '17px Georgia'; ctx.fillText('档案编号后两位', x + w / 2, y + h / 2 + 44);
  } else if (o.kind === 'cabinet') { box(ctx, o, '#3f4a3a', '#a8b89a');
    ctx.strokeStyle = '#cfd8c2'; ctx.strokeRect(x + 16, y + 16, w - 32, h - 32);
    ctx.font = '34px serif'; ctx.textAlign = 'center'; ctx.fillText('🔒', x + w / 2, y + h / 2);
  } else if (o.kind === 'vent') { box(ctx, o, '#2c343c', '#9fb4c0');
    ctx.strokeStyle = '#cfe'; ctx.lineWidth = 5;
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(x + 16, y + 24 + i * 26); ctx.lineTo(x + w - 16, y + 24 + i * 26); ctx.stroke(); }
  } else if (o.kind === 'safe') { box(ctx, o, '#23272e', '#c9a44d');
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2 - 16, 46, 0, 7); ctx.stroke();
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2 - 16, 10, 0, 7); ctx.fill();
    ctx.font = 'bold 19px Georgia'; ctx.textAlign = 'center'; ctx.fillText('保险柜 SAFE', x + w / 2, y + h - 24);
  } else if (o.kind === 'portrait') { box(ctx, o, '#4a3a28', '#c9a44d');
    ctx.fillStyle = '#c8a888'; ctx.beginPath(); ctx.arc(x + w / 2, y + 78, 38, 0, 7); ctx.fill();
    ctx.fillStyle = '#2c3444'; ctx.fillRect(x + w / 2 - 46, y + 118, 92, 76);
  } else if (o.kind === 'pipes') { ctx.strokeStyle = '#7a8a94'; ctx.lineWidth = 22;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x, y + 34 + i * 52); ctx.lineTo(x + w, y + 34 + i * 52); ctx.stroke(); }
  } else if (o.kind === 'globe') { ctx.fillStyle = '#2e6b8a'; ctx.beginPath(); ctx.arc(x + w / 2, y + 52, 48, 0, 7); ctx.fill();
    ctx.fillStyle = '#3e8a4a'; ctx.beginPath(); ctx.arc(x + w / 2 - 16, y + 38, 20, 0, 7); ctx.arc(x + w / 2 + 22, y + 66, 16, 0, 7); ctx.fill();
    ctx.fillStyle = '#5a4028'; ctx.fillRect(x + w / 2 - 6, y + 100, 12, 30);
  } else if (o.kind === 'lamp') { ctx.fillStyle = '#c9a44d'; ctx.beginPath();
    ctx.moveTo(x + 8, y + 46); ctx.lineTo(x + w - 8, y + 46); ctx.lineTo(x + w / 2 + 14, y); ctx.lineTo(x + w / 2 - 14, y); ctx.closePath(); ctx.fill();
    ctx.fillRect(x + w / 2 - 4, y + 46, 8, h - 46);
  } else if (o.kind === 'plant') { ctx.fillStyle = '#7a4a2e'; ctx.fillRect(x + 18, y + h - 44, w - 36, 44);
    ctx.strokeStyle = '#3e8a4a'; ctx.lineWidth = 7;
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(x + w / 2, y + h - 40); ctx.quadraticCurveTo(x + w / 2 + i * 22, y + 30, x + w / 2 + i * 30, y + 8); ctx.stroke(); }
  } else { box(ctx, o, '#4a4238'); }
  ctx.restore();
}
export function drawRoom(ctx, room, s) {
  ctx.fillStyle = room.wall; ctx.fillRect(0, 0, 1280, 560);
  ctx.fillStyle = room.floor; ctx.fillRect(0, 560, 1280, 160);
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.moveTo(i * 160, 560); ctx.lineTo(i * 160 - 80, 720); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,220,160,0.10)'; ctx.fillRect(0, 548, 1280, 12);
  for (const o of room.objects) drawKind(ctx, o, s);
  if (s.hover) { const o = s.hover;
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.roundRect(o.x - 6, o.y - 6, o.w + 12, o.h + 12, 10); ctx.stroke(); ctx.setLineDash([]);
    const label = `${o.verb} · ${o.label}`;
    ctx.font = 'bold 19px Georgia'; const tw = ctx.measureText(label).width + 28;
    const lx = Math.min(1260 - tw, Math.max(10, o.x + o.w / 2 - tw / 2)), ly = Math.max(64, o.y - 48);
    ctx.fillStyle = 'rgba(8,10,18,0.92)'; ctx.strokeStyle = '#ffd166';
    ctx.beginPath(); ctx.roundRect(lx, ly, tw, 36, 9); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffe9b0'; ctx.textAlign = 'center'; ctx.fillText(label, lx + tw / 2, ly + 25);
  }
}
