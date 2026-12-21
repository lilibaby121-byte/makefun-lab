// rooms.js — three cold rooms, their silhouettes and the clue chain 19+63=1963, then 742
export const W = 1280;
export const H = 720;
export const FLOOR_Y = 612;

// Each room: 2-3 interactables only. The warm copper rim marks them;
// everything else is scenery and never answers a click.
export const ROOMS = [
  {
    id: 'reading',
    name: '阅览室',
    hint: '挂画后面，好像藏着什么。',
    spots: [
      { id: 'painting', label: '挂画', x: 238, y: 168, w: 196, h: 258 },
      { id: 'drawer', label: '抽屉', x: 548, y: 428, w: 212, h: 150 },
      { id: 'ironDoor', label: '铁门', x: 972, y: 196, w: 176, h: 416 },
    ],
  },
  {
    id: 'power',
    name: '配电室',
    hint: '密码盘没电，先找保险丝。',
    spots: [
      { id: 'cabinet', label: '铁柜', x: 196, y: 252, w: 188, h: 360 },
      { id: 'knifeSwitch', label: '闸刀', x: 566, y: 238, w: 168, h: 300 },
      { id: 'keypadDoor', label: '密码', x: 956, y: 196, w: 192, h: 416 },
    ],
  },
  {
    id: 'vault',
    name: '馆长室',
    hint: '钟停下的时刻，也是答案的一部分。',
    spots: [
      { id: 'clock', label: '挂钟', x: 252, y: 150, w: 172, h: 300 },
      { id: 'archive', label: '档案', x: 540, y: 300, w: 220, h: 312 },
      { id: 'dialDoor', label: '拨盘', x: 956, y: 196, w: 192, h: 416 },
    ],
  },
];

export const CLUE_TOTAL = 7;
export const KEYPAD_CODE = '1963'; // 19 (painting) + 63 (bookmark) = the founding year
export const DIAL_CODE = '742';    // 7 (switch wall) 4 (stopped clock) 2 (archivist seal)

export const ITEM_NAMES = {
  plate19: '年份牌19',
  bookmark63: '书签63',
  brassKey: '铜钥匙',
  fuse: '保险丝',
  mark7: '墙痕7',
  hour4: '停钟4时',
  seal2: '馆长印2',
};
