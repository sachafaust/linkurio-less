// Settings of the headset itself: hands, panels, feedback. They stay in this browser.
import { T } from './_kit.js';

const cmd = (name, args) => ({ cmd: name, args }), pref = (key, value) => cmd('pref', { key, value });
export default {
  name: 'settings', slot: 'dialog', title: 'Settings', icon: 'Cog', size: [40, 38],
  layout(l, m) {
    const p = m.S.prefs || {}, part = (b, label, id, list, now, pick) => { b.put(label, b.x, b.y + 0.8, { size: T.small, color: b.C.muted, w: b.w }); b.y += 1.8; b.segment(id, list, now, pick); }, flip = (b, key, label, sub) => b.switch(key, label, !!p[key], on => pref(key, on), { sub });
    l.footer(3.2, () => l.buttons([{ id: 'back', label: 'Put panels back', do: cmd('panels.back') }, { id: 'close', label: 'Close', tone: 'primary', do: { close: true } }], { align: 'right' }));
    l.scroll('settings', b => {
      part(b, 'Main hand', 'mainHand', [{ id: 'left', label: 'Left' }, { id: 'right', label: 'Right' }], p.mainHand || 'right', id => pref('mainHand', id)); flip(b, 'single', 'One controller', 'Everything on the main hand');
      part(b, 'Panels', 'low', [{ id: 'auto', label: 'Auto' }, { id: 'high', label: 'High' }, { id: 'low', label: 'Low' }], p.low == null ? 'auto' : p.low ? 'low' : 'high', id => pref('low', id === 'auto' ? null : id === 'low')); flip(b, 'mirror', 'Mirror the panels', 'Tools at the left, selection at the right');
      part(b, 'Theme', 'theme', [{ id: 'dark', label: 'Dark' }, { id: 'light', label: 'Light' }], m.theme, id => (id === m.theme ? undefined : cmd('theme')));
      b.gap(0.2); flip(b, 'sound', 'Sound'); flip(b, 'haptics', 'Haptics', 'The controllers buzz lightly'); flip(b, 'reduceMotion', 'Reduce motion', 'The graph jumps to its place without gliding');
    });
  },
};
