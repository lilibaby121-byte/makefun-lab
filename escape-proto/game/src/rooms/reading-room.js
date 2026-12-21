// Room 1 Reading Room: tutorial chain — brass key, drawer, clock clue.
export const readingRoom = {
  id: 'reading', name: '房 1 · 阅读室 READING ROOM', wall: '#2b3040', floor: '#171a24',
  objects: [
    { id: 'bookshelf', label: '书架', verb: '查看/拾取', kind: 'shelf', x: 90, y: 150, w: 220, h: 360 },
    { id: 'clock', label: '挂钟 7:42', verb: '查看', kind: 'clock', x: 560, y: 110, w: 150, h: 150 },
    { id: 'display', label: '展柜', verb: '查看', kind: 'display', x: 380, y: 300, w: 170, h: 210 },
    { id: 'desk', label: '书桌抽屉', verb: '打开', kind: 'desk', x: 760, y: 380, w: 260, h: 150 },
    { id: 'lamp', label: '台灯', verb: '查看', kind: 'lamp', x: 700, y: 300, w: 70, h: 110 },
    { id: 'window', label: '高窗', verb: '查看', kind: 'window', x: 820, y: 110, w: 180, h: 190 },
    { id: 'plant', label: '盆栽', verb: '查看', kind: 'plant', x: 330, y: 440, w: 80, h: 110 },
    { id: 'doorPower', label: '配电间门 →', verb: '进入', kind: 'door', x: 1080, y: 210, w: 140, h: 330 },
  ],
};
