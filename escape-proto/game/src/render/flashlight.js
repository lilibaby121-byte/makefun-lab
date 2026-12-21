// Flashlight: radial light cone with distance falloff over a dim room.
export function drawFlashlight(ctx, s, w = 1280, h = 720) {
  const { x, y } = s.mouse;
  const g = ctx.createRadialGradient(x, y, 40, x, y, 340);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.55, 'rgba(2,4,10,0.35)');
  g.addColorStop(1, 'rgba(1,2,6,0.70)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const warm = ctx.createRadialGradient(x, y, 0, x, y, 300);
  warm.addColorStop(0, 'rgba(255,214,140,0.20)');
  warm.addColorStop(1, 'rgba(255,214,140,0)');
  ctx.fillStyle = warm; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,220,150,0.35)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x, y, 300, 0, Math.PI * 2); ctx.stroke();
}
