// Room 2 Power Room: fuse restores one lamp, graffiti fragment, vent route.
export const powerRoom = {
  id: 'power', name: '房 2 · 配电间 POWER ROOM', wall: '#26333a', floor: '#141a1e',
  objects: [
    { id: 'panel', label: '配电箱', verb: '装保险丝', kind: 'panel', x: 120, y: 170, w: 200, h: 280 },
    { id: 'graffiti', label: '墙上涂鸦', verb: '查看', kind: 'graffiti', x: 380, y: 150, w: 220, h: 170 },
    { id: 'toolCabinet', label: '工具柜', verb: '输三位码', kind: 'cabinet', x: 660, y: 230, w: 190, h: 300 },
    { id: 'vent', label: '通风口', verb: '拆卸', kind: 'vent', x: 900, y: 120, w: 200, h: 150 },
    { id: 'breaker', label: '总闸', verb: '拉闸', kind: 'breaker', x: 920, y: 330, w: 130, h: 190 },
    { id: 'pipes', label: '管道', verb: '查看', kind: 'pipes', x: 360, y: 360, w: 240, h: 170 },
    { id: 'crate', label: '木箱', verb: '查看', kind: 'crate', x: 130, y: 470, w: 150, h: 100 },
    { id: 'doorReading', label: '← 阅读室', verb: '返回', kind: 'door', x: 1090, y: 230, w: 130, h: 310 },
  ],
};
