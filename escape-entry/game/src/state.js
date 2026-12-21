// state.js — game state, inventory, clue chain rules, win and lose settlement
import { ROOMS, CLUE_TOTAL, KEYPAD_CODE, DIAL_CODE } from './rooms.js';

export const TIME_LIMIT = 12 * 60; // seconds of blackout before the archive seals

export function newGame() {
  return {
    started: false,
    room: 0,
    items: [],          // physical clue objects, in the order found
    flags: {},          // paintingMoved, fuseIn, powerOn, doors opened...
    steps: 0,
    elapsed: 0,
    message: '停电了。手电是你唯一的光，找齐线索，逃出档案馆。',
    card: null,         // { title, body, until } clue card sliding from the top
    overlay: null,      // 'keypad' | 'dial' | null
    entry: '',          // digits typed into the open overlay
    over: null,         // 'win' | 'lose' | null
    stall: 0,           // seconds since last progress in this room
    hintShown: false,
    fx: [],             // transient feedback effects, read by the renderer
  };
}

export function clueCount(state) {
  return state.items.length;
}

function gain(state, item, title, body, now) {
  if (!state.items.includes(item)) state.items.push(item);
  state.card = { title, body, born: now, until: now + 2.0 };
  state.fx.push({ kind: 'pickup', item, born: now });
  state.fx.push({ kind: 'slotFlash', born: now });
  state.stall = 0;
  state.hintShown = false;
}

function wrong(state, now, text) {
  state.message = text;
  state.fx.push({ kind: 'shake', born: now });
  state.fx.push({ kind: 'redEdge', born: now });
}

function openDoor(state, now, text) {
  state.message = text;
  state.overlay = null;
  state.entry = '';
  state.fx.push({ kind: 'doorLight', born: now });
  state.fx.push({ kind: 'cameraPush', born: now });
  state.stall = 0;
  state.hintShown = false;
}

// One click on an interactable. Returns nothing; mutates state.
export function actOnSpot(state, spotId, now) {
  if (state.over || state.overlay) return;
  state.steps += 1;
  const f = state.flags;
  switch (spotId) {
    case 'painting':
      if (!f.paintingMoved) {
        f.paintingMoved = true;
        gain(state, 'plate19', '线索 · 年份牌', '画后钉着铜牌，只刻了「19」。', now);
        state.message = '挂画后藏着年份牌「19」，还有一把铜钥匙。';
        gain(state, 'brassKey', '取得 · 铜钥匙', '钥匙柄上刻着档案馆的尖拱。', now);
      } else {
        state.message = '画中人望着铁门，像在等谁开锁。';
      }
      break;
    case 'drawer':
      if (!f.drawerOpen) {
        f.drawerOpen = true;
        gain(state, 'bookmark63', '线索 · 书签', '书签上写着「63」，背面一行小字：年份即密码。', now);
        state.message = '抽屉里只有一张书签：「63」。年份即密码。';
      } else {
        state.message = '抽屉空了，只剩灰尘的形状。';
      }
      break;
    case 'ironDoor':
      if (state.items.includes('brassKey')) {
        state.room = 1;
        openDoor(state, now, '铜钥匙转动，铁门后是配电室。');
      } else {
        wrong(state, now, '铁门锁着。钥匙不在这扇门上，在房间里。');
      }
      break;
    case 'cabinet':
      if (!f.cabinetOpen) {
        f.cabinetOpen = true;
        gain(state, 'fuse', '取得 · 保险丝', '完好的保险丝，玻璃管里一根银丝。', now);
        state.message = '铁柜里躺着一根保险丝。';
      } else {
        state.message = '铁柜里只剩空的熔断器座。';
      }
      break;
    case 'knifeSwitch':
      if (!f.fuseIn) {
        if (state.items.includes('fuse')) {
          f.fuseIn = true;
          state.message = '保险丝卡进闸刀座。再拉一次闸刀。';
          state.stall = 0;
        } else {
          wrong(state, now, '闸刀座空着，缺一根保险丝。');
        }
      } else if (!f.powerOn) {
        f.powerOn = true;
        gain(state, 'mark7', '线索 · 墙痕', '电流窜过，墙上荧光粉显出一个「7」。', now);
        state.message = '合闸！密码盘亮了，墙上浮出荧光的「7」。';
        state.fx.push({ kind: 'powerFlicker', born: now });
      } else {
        state.message = '闸刀合着，电流低低地嗡鸣。';
      }
      break;
    case 'keypadDoor':
      if (!f.powerOn) {
        wrong(state, now, '密码盘黑着，没有电。先合闸。');
      } else {
        state.overlay = 'keypad';
        state.entry = '';
        state.message = '四位密码。建馆的年份，你已经凑齐了。';
      }
      break;
    case 'clock':
      if (!f.clockSeen) {
        f.clockSeen = true;
        gain(state, 'hour4', '线索 · 停钟', '挂钟停在 4 时整，秒针压着一道划痕。', now);
        state.message = '挂钟停在 4 时。停电那一刻，时间也停了。';
      } else {
        state.message = '钟摆不动，只有你的手电在动。';
      }
      break;
    case 'archive':
      if (!f.archiveOpen) {
        f.archiveOpen = true;
        gain(state, 'seal2', '线索 · 馆长印', '馆长印的印面刻着「2」，墨还未干透。', now);
        state.message = '档案盒里是馆长印，印面刻着「2」。';
      } else {
        state.message = '档案按年份排着，1963 年那格是空的。';
      }
      break;
    case 'dialDoor':
      state.overlay = 'dial';
      state.entry = '';
      state.message = '三位拨盘。墙痕、停钟、馆长印，按顺序来。';
      break;
    default:
      break;
  }
}

export function pressDigit(state, digit, now) {
  if (!state.overlay || state.over) return;
  const need = state.overlay === 'keypad' ? 4 : 3;
  if (state.entry.length < need) state.entry += digit;
  state.fx.push({ kind: 'keyPress', born: now });
  if (state.entry.length === need) confirmEntry(state, now);
}

export function clearEntry(state) {
  state.entry = '';
}

export function closeOverlay(state) {
  state.overlay = null;
  state.entry = '';
}

function confirmEntry(state, now) {
  state.steps += 1;
  if (state.overlay === 'keypad') {
    if (state.entry === KEYPAD_CODE) {
      state.room = 2;
      openDoor(state, now, '1963，建馆之年。门开了，馆长室在等你。');
    } else {
      state.entry = '';
      wrong(state, now, '密码不对。19 与 63 拼成的年份，再想想。');
    }
  } else if (state.overlay === 'dial') {
    if (state.entry === DIAL_CODE) {
      state.over = 'win';
      openDoor(state, now, '742。拨盘咬合，晨光从门缝里涌进来。');
    } else {
      state.entry = '';
      wrong(state, now, '拨盘弹回原位。顺序是墙痕、停钟、馆长印。');
    }
  }
}

export function tickState(state, dt, now) {
  if (state.over) return;
  state.elapsed += dt;
  state.stall += dt;
  if (state.elapsed >= TIME_LIMIT) {
    state.elapsed = TIME_LIMIT;
    state.over = 'lose';
    state.overlay = null;
    state.message = '手电熄了。档案馆在黑暗里合上了门。';
  }
  if (state.card && now > state.card.until) state.card = null;
  state.fx = state.fx.filter((e) => now - e.born < 1.6);
}

export function roomHint(state) {
  return ROOMS[state.room].hint;
}

export function settlement(state) {
  const mins = Math.floor(state.elapsed / 60);
  const secs = Math.floor(state.elapsed % 60);
  return {
    time: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
    steps: state.steps,
    clues: `${clueCount(state)}/${CLUE_TOTAL}`,
    ending: state.over === 'win' ? '逃出档案馆' : '停电吞没',
  };
}
