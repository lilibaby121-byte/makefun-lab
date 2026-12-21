// Inventory: four-slot item bar (keys, fuse, screwdriver, code fragments).
export const ITEMS = {
  brassKey: { name: '铜钥匙', icon: '🗝' }, fuse: { name: '保险丝', icon: '⚡' },
  frag19: { name: '碎片 19', icon: '▣' }, frag63: { name: '碎片 63', icon: '▣' },
  screwdriver: { name: '螺丝刀', icon: '🪛' }, exitKey: { name: '出口钥匙', icon: '🔑' },
};
export const has = (s, id) => s.inventory.includes(id);
export function give(s, id) { if (!has(s, id)) s.inventory.push(id); }
export function drawInventory(ctx, s) {
  ctx.save(); ctx.font = '15px Georgia'; ctx.textAlign = 'center';
  for (let i = 0; i < 6; i++) {
    const x = 356 + i * 96, y = 648;
    ctx.fillStyle = 'rgba(10,14,24,.88)'; ctx.strokeStyle = '#8a7a4d'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(x, y, 82, 56, 8); ctx.fill(); ctx.stroke();
    const id = s.inventory[i];
    if (id) { ctx.font = '22px serif'; ctx.fillText(ITEMS[id].icon, x + 41, y + 27);
      ctx.font = '13px Georgia'; ctx.fillStyle = '#f2e7c8'; ctx.fillText(ITEMS[id].name, x + 41, y + 47); }
    else { ctx.fillStyle = '#556'; ctx.fillText('·', x + 41, y + 34); }
  }
  ctx.restore();
}
