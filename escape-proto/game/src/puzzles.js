// Puzzles: fixed code locks — fragments 19 and 63 always combine to 1963.
export const CODES = { toolCabinet: '742', safe: '1963' };
export function checkCode(kind, entered) { return CODES[kind] === entered; }
export function nextHint(s) {
  const f = s.flags, inv = s.inventory;
  if (!inv.includes('brassKey')) return '下一线索：书架第三层有东西反光。';
  if (!f.drawer) return '下一线索：用铜钥匙开书桌抽屉。';
  if (!f.power) return '下一线索：去配电间，把保险丝装进配电箱。';
  if (!inv.includes('frag63')) return '下一线索：灯亮后看墙上涂鸦。';
  if (!inv.includes('screwdriver')) return '下一线索：挂钟停在 7:42，试试工具柜三位锁。';
  if (!f.vent) return '下一线索：用螺丝刀拆通风口进馆长办公室。';
  if (!inv.includes('exitKey')) return '下一线索：保险柜密码 = 两片碎片拼起来。';
  if (!f.breakerOff) return '下一线索：出口电子锁带电，回配电间拉闸。';
  return '下一线索：用出口钥匙开最终门。';
}
