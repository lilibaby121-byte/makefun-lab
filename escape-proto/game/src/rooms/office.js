// Room 3 Director Office: safe code 1963, exit key, electronic exit lock.
export const office = {
  id: 'office', name: '房 3 · 馆长办公室 DIRECTOR OFFICE', wall: '#332b3a', floor: '#1a1620',
  objects: [
    { id: 'safe', label: '保险柜', verb: '输四位码', kind: 'safe', x: 110, y: 260, w: 210, h: 260 },
    { id: 'portrait', label: '馆长画像', verb: '查看', kind: 'portrait', x: 400, y: 120, w: 170, h: 220 },
    { id: 'officeDesk', label: '办公桌', verb: '查看', kind: 'desk', x: 620, y: 390, w: 280, h: 140 },
    { id: 'officeShelf', label: '档案架', verb: '查看', kind: 'shelf', x: 640, y: 130, w: 200, h: 230 },
    { id: 'officeWindow', label: '铁栏窗', verb: '查看', kind: 'window', x: 920, y: 110, w: 170, h: 200 },
    { id: 'globe', label: '地球仪', verb: '查看', kind: 'globe', x: 380, y: 400, w: 110, h: 130 },
    { id: 'exitDoor', label: '出口 EXIT', verb: '开锁逃出', kind: 'exit', x: 1090, y: 200, w: 140, h: 340 },
    { id: 'doorPowerBack', label: '← 配电间', verb: '返回', kind: 'door', x: 40, y: 560, w: 120, h: 70 },
  ],
};
